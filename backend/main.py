"""Lightweight local Edge-TTS service for Studio."""

from __future__ import annotations

import asyncio
import re
import subprocess
import tempfile
import wave
from pathlib import Path
from typing import Optional

import edge_tts
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

EDGE_VOICES = [
    {"id": "auto", "label": "Auto Rotate (Andrew / Ryan / Guy)"},
    {"id": "en-US-AndrewNeural", "label": "en-US-AndrewNeural (Warm Narrator)"},
    {"id": "en-GB-RyanNeural", "label": "en-GB-RyanNeural (British Mystery)"},
    {"id": "en-US-GuyNeural", "label": "en-US-GuyNeural (Deep Crisp)"},
    {"id": "en-US-ChristopherNeural", "label": "en-US-ChristopherNeural (Authoritative)"},
    {"id": "en-US-AriaNeural", "label": "en-US-AriaNeural (Dynamic Storyteller)"},
]

VOICE_ROTATION = [
    "en-US-AndrewNeural",
    "en-GB-RyanNeural",
    "en-US-GuyNeural",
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
        proc = subprocess.run(cmd, capture_output=True, text=True)
        if proc.returncode != 0:
            raise RuntimeError(f"FFmpeg WAV conversion failed: {proc.stderr.strip()}")
        duration = _get_audio_duration(clean_wav)
        return clean_wav.read_bytes(), chosen_voice, duration


@app.get("/api/health")
def api_health():
    return {"status": "ok", "tts_ready": True}


@app.get("/api/settings")
def api_settings():
    return {
        "channel_name": "Studio",
        "providers": {
            "ollama": {
                "base_url": "http://localhost:11434",
                "enabled": True,
                "discovered_models": ["qwen3"],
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
        wav_bytes, chosen_voice, duration = await asyncio.to_thread(
            _synthesize_wav_sync, req.text, req.voice
        )
        return Response(
            content=wav_bytes,
            media_type="audio/wav",
            headers={
                "X-TTS-Voice": chosen_voice,
                "X-TTS-Duration": f"{duration:.3f}",
            },
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
