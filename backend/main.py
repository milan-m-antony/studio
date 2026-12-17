"""Commercial-safe local Kokoro-82M + Faster-Whisper + CC0 SFX service for Studio."""

from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel

from audio_service import (
    ASSETS_MUSIC_DIR,
    ASSETS_SFX_DIR,
    KOKORO_PRESET_VOICES,
    list_local_music_tracks,
    map_voice_to_kokoro,
    resolve_sfx_tags,
    synthesize_kokoro_bundle,
)
from model_service import (
    ASSETS_MODELS_DIR,
    list_cached_models,
    resolve_models_and_textures,
)

EDGE_VOICES = KOKORO_PRESET_VOICES

VOICE_ROTATION = [
    "am_michael",
    "am_adam",
    "bm_george",
]

app = FastAPI(title="Studio Local Kokoro Audio API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class TtsSynthesizeRequest(BaseModel):
    text: str
    voice: Optional[str] = None


@app.get("/api/health")
def api_health():
    return {"status": "ok", "tts_ready": True}


@app.get("/api/settings")
def api_settings():
    discovered = []
    try:
        import json
        import urllib.request

        with urllib.request.urlopen("http://127.0.0.1:11434/api/tags", timeout=2) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
            discovered = [
                str(m.get("name", "")).strip()
                for m in payload.get("models", [])
                if str(m.get("name", "")).strip()
            ]
    except Exception:
        discovered = []

    return {
        "channel_name": "Studio",
        "providers": {
            "ollama": {
                "base_url": "http://localhost:11434",
                "enabled": True,
                "discovered_models": discovered,
            }
        },
        "render_defaults": {
            "orientation": "9:16",
            "fps": 30,
            "tts_voice": "auto",
        },
        "voice_options": EDGE_VOICES,
    }


@app.post("/api/tts/synthesize")
async def api_tts_synthesize(req: TtsSynthesizeRequest):
    try:
        # Commercial-safe default: Kokoro-82M Apache-2.0 local TTS + silence trim
        bundle = await asyncio.to_thread(synthesize_kokoro_bundle, req.text, req.voice)
        import base64 as _b64

        return Response(
            content=_b64.b64decode(bundle["wavBase64"]),
            media_type="audio/wav",
            headers={
                "X-TTS-Engine": "kokoro-82m",
                "X-TTS-License": "Apache-2.0",
                "X-TTS-Voice": bundle["voice"],
                "X-TTS-Duration": f"{bundle['duration']:.3f}",
            },
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Kokoro-82M TTS synthesis failed: {exc}")


class KokoroBundleRequest(BaseModel):
    text: str = ""
    voice: Optional[str] = "am_michael"
    cues: Optional[list[dict]] = None
    speed: Optional[float] = 1.15


@app.post("/api/tts/kokoro_bundle")
async def api_tts_kokoro_bundle(req: KokoroBundleRequest):
    try:
        return await asyncio.to_thread(
            synthesize_kokoro_bundle,
            req.text,
            map_voice_to_kokoro(req.voice),
            req.cues,
            float(req.speed or 1.15),
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


class SfxResolveRequest(BaseModel):
    tags: list[str]
    force_refresh: bool = False


@app.post("/api/sfx/resolve")
async def api_sfx_resolve(req: SfxResolveRequest):
    try:
        return await asyncio.to_thread(resolve_sfx_tags, req.tags, req.force_refresh)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.get("/api/sfx/file/{filename}")
def api_sfx_file(filename: str):
    safe_name = Path(filename).name
    target = ASSETS_SFX_DIR / safe_name
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="SFX file not found.")
    return FileResponse(str(target), media_type="audio/wav")


@app.get("/api/music/list")
def api_music_list():
    return {"tracks": list_local_music_tracks()}


@app.get("/api/music/file/{filename}")
def api_music_file(filename: str):
    safe_name = Path(filename).name
    target = ASSETS_MUSIC_DIR / safe_name
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="Music file not found.")
    return FileResponse(str(target))


class ModelResolveRequest(BaseModel):
    keywords: list[str] = []
    textures: list[str] = []
    packs: list[str] = []
    force_refresh: bool = False


@app.post("/api/models/resolve")
async def api_models_resolve(req: ModelResolveRequest):
    try:
        return await asyncio.to_thread(
            resolve_models_and_textures,
            req.keywords,
            req.textures,
            req.packs,
            req.force_refresh,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.get("/api/models/list")
def api_models_list():
    return list_cached_models()


LIBRARY_ASSETS_DIR = Path(__file__).resolve().parent.parent / "assets" / "library"
LIBRARY_ASSETS_DIR.mkdir(parents=True, exist_ok=True)


@app.post("/api/library/assets/save")
async def api_library_assets_save(
    asset_id: str = Form(...),
    meta_json: str = Form("{}"),
    model_glb: Optional[UploadFile] = File(None),
    thumbnail_png: Optional[UploadFile] = File(None),
):
    import json as _json
    import re as _re

    safe_id = _re.sub(r"[^a-zA-Z0-9_-]+", "_", asset_id.strip()) or "custom_glb"
    asset_dir = (LIBRARY_ASSETS_DIR / safe_id).resolve()
    if LIBRARY_ASSETS_DIR.resolve() not in asset_dir.parents:
        raise HTTPException(status_code=400, detail="Invalid asset_id")
    asset_dir.mkdir(parents=True, exist_ok=True)

    model_url = None
    if model_glb is not None:
        glb_bytes = await model_glb.read()
        (asset_dir / "model.glb").write_bytes(glb_bytes)
        model_url = f"/api/library/files/{safe_id}/model.glb"

    thumbnail_url = None
    if thumbnail_png is not None:
        png_bytes = await thumbnail_png.read()
        (asset_dir / "thumbnail.png").write_bytes(png_bytes)
        thumbnail_url = f"/api/library/files/{safe_id}/thumbnail.png"

    try:
        meta_obj = _json.loads(meta_json) if meta_json else {}
    except Exception:
        meta_obj = {}
    if model_url:
        meta_obj["modelUrl"] = model_url
    if thumbnail_url:
        meta_obj["thumbnailUrl"] = thumbnail_url
    meta_obj["asset_id"] = safe_id
    (asset_dir / "meta.json").write_text(_json.dumps(meta_obj, indent=2), encoding="utf-8")

    return {
        "ok": True,
        "asset_id": safe_id,
        "modelUrl": model_url,
        "thumbnailUrl": thumbnail_url,
    }


@app.get("/api/library/files/{asset_id}/{filename}")
def api_library_file(asset_id: str, filename: str):
    import re as _re

    safe_id = _re.sub(r"[^a-zA-Z0-9_-]+", "_", asset_id.strip())
    safe_name = Path(filename).name
    target = (LIBRARY_ASSETS_DIR / safe_id / safe_name).resolve()
    if LIBRARY_ASSETS_DIR.resolve() not in target.parents or not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="Library asset file not found.")
    media = (
        "model/gltf-binary"
        if target.suffix.lower() == ".glb"
        else "image/png"
        if target.suffix.lower() == ".png"
        else None
    )
    return FileResponse(str(target), media_type=media)


@app.get("/api/models/file/{subpath:path}")
def api_models_file(subpath: str):
    base = ASSETS_MODELS_DIR.resolve()
    target = (base / subpath).resolve()
    if base not in target.parents or not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="Model or texture file not found.")
    media = "model/gltf-binary" if target.suffix.lower() == ".glb" else None
    return FileResponse(str(target), media_type=media)


class ImageGenerateRequest(BaseModel):
    prompt: str
    api_key: str
    model: Optional[str] = "gpt-image-1"
    size: Optional[str] = "1024x1536"
    background: Optional[str] = None
    output_format: Optional[str] = None
    reference_image_data_url: Optional[str] = None


def _generate_openai_image_sync(req: ImageGenerateRequest) -> dict:
    import base64
    import json
    import urllib.error
    import urllib.request
    import uuid

    api_key = (req.api_key or "").strip()
    if not api_key:
        raise ValueError("OpenAI API key is required for ChatGPT Image Generation.")
    prompt = " ".join((req.prompt or "").split())
    if not prompt:
        raise ValueError("Image generation prompt cannot be empty.")

    model = req.model or "gpt-image-1"
    size = req.size or "1024x1536"
    ref_url = (req.reference_image_data_url or "").strip()

    try:
        if ref_url.startswith("data:image/") and ";base64," in ref_url and model == "gpt-image-1":
            header, b64_data = ref_url.split(";base64,", 1)
            img_bytes = base64.b64decode(b64_data)
            ext = "png" if "png" in header else "jpg"
            boundary = f"----StudioBoundary{uuid.uuid4().hex}"
            parts = []

            def add_field(name: str, val: str):
                parts.append(
                    f"--{boundary}\r\n"
                    f'Content-Disposition: form-data; name="{name}"\r\n\r\n'
                    f"{val}\r\n".encode("utf-8")
                )

            add_field("model", "gpt-image-1")
            add_field("prompt", prompt)
            add_field("size", size)
            if req.background:
                add_field("background", str(req.background))
            if req.output_format:
                add_field("output_format", str(req.output_format))
            parts.append(
                (
                    f"--{boundary}\r\n"
                    f'Content-Disposition: form-data; name="image"; filename="reference.{ext}"\r\n'
                    f"Content-Type: image/{ext}\r\n\r\n"
                ).encode("utf-8")
                + img_bytes
                + b"\r\n"
            )
            parts.append(f"--{boundary}--\r\n".encode("utf-8"))
            body = b"".join(parts)

            request = urllib.request.Request(
                "https://api.openai.com/v1/images/edits",
                data=body,
                method="POST",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": f"multipart/form-data; boundary={boundary}",
                },
            )
        else:
            payload: dict = {
                "model": model,
                "prompt": prompt,
                "size": size,
            }
            if model == "gpt-image-1":
                if req.background:
                    payload["background"] = str(req.background)
                if req.output_format:
                    payload["output_format"] = str(req.output_format)
            elif model == "dall-e-3":
                payload["response_format"] = "b64_json"
            request = urllib.request.Request(
                "https://api.openai.com/v1/images/generations",
                data=json.dumps(payload).encode("utf-8"),
                method="POST",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
            )

        with urllib.request.urlopen(request, timeout=90) as resp:
            result = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        err_text = exc.read().decode("utf-8", errors="replace")
        try:
            err_json = json.loads(err_text)
            msg = err_json.get("error", {}).get("message") or err_text
        except Exception:
            msg = err_text
        raise RuntimeError(f"OpenAI Image API ({exc.code}): {msg}")

    data_items = result.get("data") or []
    if not data_items:
        raise RuntimeError("OpenAI Image API returned no image data.")
    first = data_items[0]
    b64 = first.get("b64_json")
    if b64:
        data_url = f"data:image/png;base64,{b64}"
    elif first.get("url"):
        with urllib.request.urlopen(first["url"], timeout=30) as img_resp:
            raw = img_resp.read()
        data_url = f"data:image/png;base64,{base64.b64encode(raw).decode('ascii')}"
    else:
        raise RuntimeError("OpenAI Image API response missing b64_json or url.")

    return {
        "data_url": data_url,
        "model": model,
        "revised_prompt": first.get("revised_prompt"),
    }


class PackageSaveRequest(BaseModel):
    slug: str
    story: dict
    words: list = []
    sfx: list = []
    voice_wav_base64: Optional[str] = None


@app.post("/api/package/save")
async def api_package_save(req: PackageSaveRequest):
    import base64
    import json
    import re
    from pathlib import Path

    clean_slug = re.sub(r"[^a-z0-9-]+", "-", (req.slug or "studio-story").lower()).strip("-") or "studio-story"
    pkg_dir = Path(__file__).resolve().parent.parent / "story-packages" / clean_slug
    pkg_dir.mkdir(parents=True, exist_ok=True)

    (pkg_dir / "story.json").write_text(json.dumps(req.story, indent=2), encoding="utf-8")
    (pkg_dir / "words.json").write_text(json.dumps(req.words, indent=2), encoding="utf-8")
    (pkg_dir / "sfx.json").write_text(json.dumps(req.sfx, indent=2), encoding="utf-8")

    if req.voice_wav_base64:
        raw_b64 = req.voice_wav_base64.split(",", 1)[-1]
        (pkg_dir / "voice.wav").write_bytes(base64.b64decode(raw_b64))
    else:
        (pkg_dir / "voice.wav").write_bytes(b"")

    return {
        "ok": True,
        "slug": clean_slug,
        "path": str(pkg_dir),
        "files": ["story.json", "voice.wav", "words.json", "sfx.json"],
    }


@app.post("/api/images/generate")
async def api_images_generate(req: ImageGenerateRequest):
    try:
        return await asyncio.to_thread(_generate_openai_image_sync, req)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


if __name__ == "__main__":
    import uvicorn

    # Guard pythonw.exe (sys.stdout/stderr == None) so Uvicorn never fails calling isatty()
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")
    if sys.stderr is None:
        sys.stderr = open(os.devnull, "w", encoding="utf-8")
    uvicorn.run(app, host="127.0.0.1", port=8000, use_colors=False, access_log=False)
