"""Lightweight local Edge-TTS service for Studio."""

from __future__ import annotations

import asyncio
import os
import re
import subprocess
import tempfile
import wave
from pathlib import Path
from typing import Optional

import edge_tts
from fastapi import FastAPI, HTTPException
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

EDGE_VOICES = KOKORO_PRESET_VOICES

VOICE_ROTATION = [
    "am_michael",
    "am_adam",
    "bm_george",
]

app = FastAPI(title="Studio Local TTS API", version="1.0.0")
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


def _get_audio_duration(wav_path: Path) -> float:
    with wave.open(str(wav_path), "rb") as wf:
        frames = wf.getnframes()
        rate = wf.getframerate()
        return round(frames / float(rate), 3) if rate else 0.0


async def _run_edge_tts(text: str, voice: str, out_mp3: Path) -> None:
    communicate = edge_tts.Communicate(text=text, voice=voice)
    await communicate.save(str(out_mp3))


def _synthesize_wav_sync(script_text: str, voice: Optional[str] = None) -> tuple[bytes, str, float]:
    chosen_voice = voice if voice and voice != "auto" else VOICE_ROTATION[0]
    clean = re.sub(r"[^\w\s.,!?;:'\"()\-%$/&]", " ", script_text)
    clean = " ".join(clean.strip().split())
    if not clean:
        raise ValueError("TTS script text cannot be empty.")

    with tempfile.TemporaryDirectory(prefix="studio_tts_") as tmp:
        out_dir = Path(tmp)
        raw_mp3 = out_dir / "voice_raw.mp3"
        clean_wav = out_dir / "voice.wav"
        asyncio.run(_run_edge_tts(clean, chosen_voice, raw_mp3))

        cmd = [
            "ffmpeg",
            "-y",
            "-i",
            str(raw_mp3),
            "-af",
            "silenceremove=start_periods=1:start_threshold=-45dB:"
            "stop_periods=-1:stop_duration=0.25:stop_threshold=-45dB,aresample=48000",
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            str(clean_wav),
        ]
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000) if os.name == "nt" else 0,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"FFmpeg WAV conversion failed: {proc.stderr.strip()}")
        duration = _get_audio_duration(clean_wav)
        return clean_wav.read_bytes(), chosen_voice, duration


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
        try:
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
        except Exception:
            wav_bytes, chosen_voice, duration = await asyncio.to_thread(
                _synthesize_wav_sync, req.text, req.voice
            )
            return Response(
                content=wav_bytes,
                media_type="audio/wav",
                headers={
                    "X-TTS-Engine": "edge-tts-fallback",
                    "X-TTS-Voice": chosen_voice,
                    "X-TTS-Duration": f"{duration:.3f}",
                },
            )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


class KokoroBundleRequest(BaseModel):
    text: str = ""
    voice: Optional[str] = "am_michael"
    cues: Optional[list[dict]] = None
    speed: Optional[float] = 1.03


@app.post("/api/tts/kokoro_bundle")
async def api_tts_kokoro_bundle(req: KokoroBundleRequest):
    try:
        return await asyncio.to_thread(
            synthesize_kokoro_bundle,
            req.text,
            map_voice_to_kokoro(req.voice),
            req.cues,
            float(req.speed or 1.03),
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


class ImageGenerateRequest(BaseModel):
    prompt: str
    api_key: str
    model: Optional[str] = "gpt-image-1"
    size: Optional[str] = "1024x1536"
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
            if model == "dall-e-3":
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


@app.post("/api/images/generate")
async def api_images_generate(req: ImageGenerateRequest):
    try:
        return await asyncio.to_thread(_generate_openai_image_sync, req)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
