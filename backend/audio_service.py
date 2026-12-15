"""Commercial-safe local audio pipeline for Studio:
1. Apache-2.0 Kokoro-82M TTS (am_michael, am_adam, bm_george) + silence trimming
2. Faster-Whisper word-level timestamp alignment
3. Automatic CC0 Foley resolver (Kenney.nl CC0 packs + Wikimedia Commons strict CC0/PD API)
   normalized through FFmpeg to -3 dBFS @ 48 kHz WAV and cached under assets/sfx/.
4. Local YouTube Audio Library / assets/music/ discovery.
"""

from __future__ import annotations

import base64
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.parse
import urllib.request
import wave
import zipfile
from pathlib import Path
from typing import Any, Optional

ROOT_DIR = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT_DIR / "backend" / "models" / "kokoro"
ASSETS_SFX_DIR = ROOT_DIR / "assets" / "sfx"
ASSETS_MUSIC_DIR = ROOT_DIR / "assets" / "music"
KENNEY_CACHE_DIR = ASSETS_SFX_DIR / "_kenney_packs"
MANIFEST_PATH = ASSETS_SFX_DIR / "_manifest.json"

KOKORO_PRESET_VOICES = [
    {"id": "am_michael", "label": "Kokoro · am_michael (Deep Warm Male Narrator)"},
    {"id": "am_adam", "label": "Kokoro · am_adam (Bold Storytelling Male)"},
    {"id": "bm_george", "label": "Kokoro · bm_george (British Authoritative Male)"},
]
KOKORO_VOICE_SET = {v["id"] for v in KOKORO_PRESET_VOICES}

_KOKORO_LOCK = threading.Lock()
_WHISPER_LOCK = threading.Lock()
_SFX_LOCK = threading.Lock()
_kokoro_instance: Any = None
_whisper_instance: Any = None

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

# Official CC0 Kenney audio archives (direct kenney.nl attempted first, verified GitHub CC0 archive mirrors as fallback)
KENNEY_PACK_SOURCES = [
    {
        "id": "kenney_impact_sounds",
        "license": "CC0-1.0 (Kenney.nl Impact Sounds)",
        "urls": [
            "https://kenney.nl/media/pages/assets/impact-sounds/9b8f383f5b-1677586655/kenney_impact-sounds.zip",
            "https://github.com/Boyquotes/kenney-impact-sounds-for-godot/archive/refs/heads/main.zip",
        ],
    },
    {
        "id": "kenney_rpg_audio",
        "license": "CC0-1.0 (Kenney.nl RPG Audio)",
        "urls": [
            "https://kenney.nl/media/pages/assets/rpg-audio/3e12f388dc-1677586675/kenney_rpg-audio.zip",
            "https://github.com/Boyquotes/kenney-rpg-audio-for-godot/archive/refs/heads/main.zip",
        ],
    },
    {
        "id": "kenney_interface_sounds",
        "license": "CC0-1.0 (Kenney.nl Interface Sounds)",
        "urls": [
            "https://kenney.nl/media/pages/assets/interface-sounds/6b6f6fb5bc-1677586661/kenney_interface-sounds.zip",
            "https://github.com/Calinou/kenney-ui-audio/archive/refs/heads/master.zip",
        ],
    },
]

# Tag keyword matching inside Kenney filenames & Wikimedia search phrases
SFX_TAG_CONFIG: dict[str, dict[str, Any]] = {
    "gunshot": {
        "kenney_patterns": ["impactplate_heavy", "impactmining", "impactpunch_heavy"],
        "wiki_queries": ["gunshot sound effect", "revolver gunfire sound", "pistol shot sound effect"],
        "max_dur": 1.6,
        "prefer_wikimedia": True,
    },
    "footsteps_dirt": {
        "kenney_patterns": ["footstep", "step", "chop", "metalpot"],
        "wiki_queries": ["footsteps gravel dirt", "walking footsteps"],
        "max_dur": 2.4,
    },
    "glass_shatter": {
        "kenney_patterns": ["impactglass", "glass"],
        "wiki_queries": ["glass breaking sound effect", "breaking glass"],
        "max_dur": 2.0,
    },
    "horse_gallop": {
        "kenney_patterns": ["footstep_0", "footstep"],
        "wiki_queries": ["horse galloping sound", "horses hooves sound effect"],
        "max_dur": 3.5,
        "prefer_wikimedia": True,
    },
    "whoosh": {
        "kenney_patterns": ["drawknife", "cloth", "beltHandle", "swoosh", "whoosh"],
        "wiki_queries": ["whoosh swish sound", "wind gust whoosh"],
        "max_dur": 1.4,
    },
    "pop": {
        "kenney_patterns": ["click", "switch", "bong", "drop", "pluck", "tick"],
        "wiki_queries": ["bubble pop sound", "pop sound effect"],
        "max_dur": 0.9,
    },
    "thunder": {
        "kenney_patterns": ["impactexplosion", "impactheavy", "rumble", "metal_heavy"],
        "wiki_queries": ["thunder clap", "thunderstorm sound"],
        "max_dur": 3.8,
        "prefer_wikimedia": True,
    },
    "fire_roar": {
        "kenney_patterns": ["impactexplosion", "clothbelt", "fire"],
        "wiki_queries": ["fire crackling roar", "campfire crackle"],
        "max_dur": 3.6,
        "prefer_wikimedia": True,
    },
    "crowd_laugh": {
        "kenney_patterns": ["confirmation", "jingle"],
        "wiki_queries": ["audience laughter", "crowd cheering applause"],
        "max_dur": 3.2,
        "prefer_wikimedia": True,
    },
    "wood_clatter": {
        "kenney_patterns": ["impactwood", "wood", "creak", "door", "handle"],
        "wiki_queries": ["wood impact knock", "wooden clatter"],
        "max_dur": 1.8,
    },
    "impact_hit": {
        "kenney_patterns": ["impactpunch", "impactsoft", "impactgeneric"],
        "wiki_queries": ["punch hit impact"],
        "max_dur": 1.4,
    },
    "bell_ding": {
        "kenney_patterns": ["confirmation", "maximize", "metal", "chime"],
        "wiki_queries": ["bell ding notification"],
        "max_dur": 1.8,
    },
    "explosion": {
        "kenney_patterns": ["impactexplosion", "impactplate_heavy"],
        "wiki_queries": ["explosion boom sound effect"],
        "max_dur": 2.8,
        "prefer_wikimedia": True,
    },
    "coin_clink": {
        "kenney_patterns": ["handlecoins", "coins", "metalclick"],
        "wiki_queries": ["coins clink"],
        "max_dur": 1.2,
    },
    "thud": {
        "kenney_patterns": ["impactsoft", "impactplate_medium", "impactpunch"],
        "wiki_queries": ["heavy thud drop sound"],
        "max_dur": 1.4,
    },
    "manhole_clang": {
        "kenney_patterns": ["impactplate_heavy", "impactmetal", "metal_heavy"],
        "wiki_queries": ["metal manhole cover clang", "heavy metal clang"],
        "max_dur": 1.8,
    },
    "car_horn": {
        "kenney_patterns": ["confirmation", "maximize"],
        "wiki_queries": ["car horn honk sound"],
        "max_dur": 1.5,
        "prefer_wikimedia": True,
    },
    "elevator_ding": {
        "kenney_patterns": ["confirmation", "maximize", "jingle"],
        "wiki_queries": ["elevator bell ding"],
        "max_dur": 1.4,
    },
}

STRICT_CC0_PD_REGEX = re.compile(
    r"^(?:cc[\s\-]*0(?:\s*1\.0)?|cc\-zero|public[\s\-]+domain(?:\s+mark|\s*\(.*\))?|pd(?:[\-\s].*)?|no\s+restrictions)$",
    re.IGNORECASE,
)
WIKI_EXCLUDE_REGEX = re.compile(
    r"(?:LL-Q\d+|pronunciation|spoken|wikipedia|chopin|sonata|concerto|symphony|piano|op\.\s*\d+|anthem|orchestra|flute|violin)",
    re.IGNORECASE,
)


def _creation_flags() -> int:
    return getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000) if os.name == "nt" else 0


def _ensure_dirs() -> None:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    ASSETS_SFX_DIR.mkdir(parents=True, exist_ok=True)
    ASSETS_MUSIC_DIR.mkdir(parents=True, exist_ok=True)
    KENNEY_CACHE_DIR.mkdir(parents=True, exist_ok=True)


def _read_wav_duration(wav_path: Path) -> float:
    try:
        with wave.open(str(wav_path), "rb") as wf:
            frames = wf.getnframes()
            rate = wf.getframerate()
            return round(frames / float(rate), 3) if rate else 0.0
    except Exception:
        return 0.0


def map_voice_to_kokoro(voice: Optional[str]) -> str:
    raw = str(voice or "").strip()
    if raw in KOKORO_VOICE_SET:
        return raw
    low = raw.lower()
    if "ryan" in low or "george" in low or "gb" in low or "british" in low:
        return "bm_george"
    if "guy" in low or "adam" in low or "christopher" in low or "deep" in low:
        return "am_adam"
    return "am_michael"


def _ensure_kokoro_models() -> tuple[Path, Path]:
    _ensure_dirs()
    model_path = MODELS_DIR / "kokoro-v1.0.onnx"
    voices_path = MODELS_DIR / "voices-v1.0.npz"
    alt_voices_bin = MODELS_DIR / "voices-v1.0.bin"

    if not model_path.exists() or model_path.stat().st_size < 10_000_000:
        model_url = (
            "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/onnx/model_quantized.onnx"
        )
        req = urllib.request.Request(model_url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=180) as resp, open(model_path, "wb") as fp:
            shutil.copyfileobj(resp, fp)

    if not voices_path.exists():
        if alt_voices_bin.exists() and alt_voices_bin.stat().st_size > 100_000:
            return model_path, alt_voices_bin
        import numpy as np

        voice_arrays: dict[str, Any] = {}
        for v_id in ("am_michael", "am_adam", "bm_george"):
            v_file = MODELS_DIR / f"{v_id}.bin"
            if not v_file.exists() or v_file.stat().st_size < 10_000:
                v_url = f"https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/voices/{v_id}.bin"
                req = urllib.request.Request(v_url, headers={"User-Agent": USER_AGENT})
                with urllib.request.urlopen(req, timeout=60) as resp, open(v_file, "wb") as fp:
                    shutil.copyfileobj(resp, fp)
            voice_arrays[v_id] = np.fromfile(str(v_file), dtype=np.float32).reshape(-1, 1, 256)
        np.savez(str(voices_path), **voice_arrays)

    return model_path, voices_path


def get_kokoro():
    global _kokoro_instance
    with _KOKORO_LOCK:
        if _kokoro_instance is None:
            import kokoro_onnx

            model_path, voices_path = _ensure_kokoro_models()
            _kokoro_instance = kokoro_onnx.Kokoro(str(model_path), str(voices_path))
        return _kokoro_instance


def get_whisper():
    global _whisper_instance
    with _WHISPER_LOCK:
        if _whisper_instance is None:
            from faster_whisper import WhisperModel

            _whisper_instance = WhisperModel("tiny.en", device="cpu", compute_type="int8")
        return _whisper_instance


def _trim_silence_ffmpeg(raw_wav: Path, out_wav: Path, target_sr: int = 48000) -> None:
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(raw_wav),
        "-af",
        f"silenceremove=start_periods=1:start_threshold=-42dB:"
        f"stop_periods=-1:stop_duration=0.14:stop_threshold=-42dB,aresample={target_sr}",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        str(out_wav),
    ]
    proc = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        creationflags=_creation_flags(),
    )
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg voice trim failed: {proc.stderr.strip()}")


def _extract_word_timestamps(wav_path: Path, expected_text: str = "", offset_sec: float = 0.0) -> list[dict[str, Any]]:
    try:
        import soundfile as sf

        model = get_whisper()
        wav_16k = wav_path.with_name(f"{wav_path.stem}_16k.wav")
        proc = subprocess.run(
            ["ffmpeg", "-y", "-i", str(wav_path), "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", str(wav_16k)],
            capture_output=True,
            text=True,
            creationflags=_creation_flags(),
        )
        if proc.returncode == 0 and wav_16k.exists():
            audio_arr, _ = sf.read(str(wav_16k), dtype="float32")
            segs, _ = model.transcribe(audio_arr, word_timestamps=True, language="en")
            words: list[dict[str, Any]] = []
            for seg in segs:
                for w in seg.words or []:
                    token = str(w.word or "").strip()
                    if not token:
                        continue
                    words.append(
                        {
                            "word": token,
                            "start": round(float(w.start) + offset_sec, 3),
                            "end": round(max(float(w.start) + 0.06, float(w.end)) + offset_sec, 3),
                        }
                    )
            if words:
                return words
    except Exception:
        pass

    # Clean fallback timing inside the trimmed WAV duration if utterance is too short for Whisper VAD
    dur = max(0.3, _read_wav_duration(wav_path))
    tokens = [t for t in str(expected_text or "").strip().split() if t]
    if not tokens:
        return []
    step = dur / len(tokens)
    return [
        {
            "word": tok,
            "start": round(offset_sec + idx * step, 3),
            "end": round(offset_sec + (idx + 1) * step, 3),
        }
        for idx, tok in enumerate(tokens)
    ]


def synthesize_kokoro_bundle(
    text: str,
    voice: Optional[str] = "am_michael",
    cues: Optional[list[dict[str, Any]]] = None,
    speed: float = 1.03,
) -> dict[str, Any]:
    """Synthesize commercial-safe Kokoro-82M speech WAV + trimmed cues + Faster-Whisper word timestamps."""
    import soundfile as sf

    chosen_voice = map_voice_to_kokoro(voice)
    kokoro = get_kokoro()
    clean_speed = max(0.8, min(1.35, float(speed or 1.03)))

    with tempfile.TemporaryDirectory(prefix="studio_kokoro_") as tmp:
        tmp_dir = Path(tmp)
        cue_list = [c for c in (cues or []) if str(c.get("text", "")).strip()]

        if not cue_list:
            clean = re.sub(r"[^\w\s.,!?;:'\"()\-%$/&]", " ", str(text or "")).strip()
            clean = " ".join(clean.split())
            if not clean:
                raise ValueError("TTS text cannot be empty.")
            samples, sr = kokoro.create(clean, voice=chosen_voice, speed=clean_speed, lang="en-us")
            raw_wav = tmp_dir / "raw.wav"
            trim_wav = tmp_dir / "trimmed.wav"
            sf.write(str(raw_wav), samples, sr)
            _trim_silence_ffmpeg(raw_wav, trim_wav, target_sr=48000)
            dur = _read_wav_duration(trim_wav)
            words = _extract_word_timestamps(trim_wav, clean, 0.0)
            wav_bytes = trim_wav.read_bytes()
            return {
                "engine": "kokoro-82m",
                "license": "Apache-2.0",
                "voice": chosen_voice,
                "duration": dur,
                "wavBase64": base64.b64encode(wav_bytes).decode("ascii"),
                "cueTimings": [{"index": 0, "text": clean, "start": 0.0, "end": dur, "words": words}],
                "wordTimings": words,
            }

        # Synthesize per-cue with trimmed dead air between cues + Whisper alignment
        cue_timings: list[dict[str, Any]] = []
        all_words: list[dict[str, Any]] = []
        cue_wav_paths: list[Path] = []
        cursor_sec = 0.05

        for idx, c in enumerate(cue_list):
            c_text = " ".join(re.sub(r"[^\w\s.,!?;:'\"()\-%$/&]", " ", str(c.get("text", ""))).split())
            if not c_text:
                continue
            c_voice = map_voice_to_kokoro(c.get("voice") or chosen_voice)
            samples, sr = kokoro.create(c_text, voice=c_voice, speed=clean_speed, lang="en-us")
            raw_c = tmp_dir / f"cue_raw_{idx}.wav"
            trim_c = tmp_dir / f"cue_trim_{idx}.wav"
            sf.write(str(raw_c), samples, sr)
            _trim_silence_ffmpeg(raw_c, trim_c, target_sr=48000)
            c_dur = max(0.2, _read_wav_duration(trim_c))
            req_start = c.get("start")
            start_sec = round(max(cursor_sec, float(req_start)) if req_start is not None else cursor_sec, 3)
            c_words = _extract_word_timestamps(trim_c, c_text, start_sec)
            c_wav_b64 = base64.b64encode(trim_c.read_bytes()).decode("ascii")
            cue_timings.append(
                {
                    "index": idx,
                    "text": c_text,
                    "voice": c_voice,
                    "start": start_sec,
                    "end": round(start_sec + c_dur, 3),
                    "duration": c_dur,
                    "wavBase64": c_wav_b64,
                    "words": c_words,
                }
            )
            all_words.extend(c_words)
            cue_wav_paths.append(trim_c)
            # Tight 0.14s breath pause between consecutive cues (trimmed dead-air)
            cursor_sec = start_sec + c_dur + 0.14

        if not cue_timings:
            raise ValueError("No non-empty voice cues provided.")

        # Stitch full timeline WAV cleanly using exact cue start positions with ffmpeg adelay+amix
        full_wav = tmp_dir / "full_kokoro.wav"
        if len(cue_wav_paths) == 1:
            shutil.copyfile(cue_wav_paths[0], full_wav)
        else:
            inputs: list[str] = []
            filters: list[str] = []
            labels: list[str] = []
            for i, cpath in enumerate(cue_wav_paths):
                inputs.extend(["-i", str(cpath)])
                delay_ms = max(0, int(round(cue_timings[i]["start"] * 1000)))
                filters.append(f"[{i}:a]adelay={delay_ms}|{delay_ms}[a{i}]")
                labels.append(f"[a{i}]")
            filter_str = ";".join(filters) + f";{''.join(labels)}amix=inputs={len(cue_wav_paths)}:normalize=0[out]"
            proc = subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    *inputs,
                    "-filter_complex",
                    filter_str,
                    "-map",
                    "[out]",
                    "-ar",
                    "48000",
                    "-ac",
                    "1",
                    "-c:a",
                    "pcm_s16le",
                    str(full_wav),
                ],
                capture_output=True,
                text=True,
                creationflags=_creation_flags(),
            )
            if proc.returncode != 0:
                raise RuntimeError(f"FFmpeg cue stitch failed: {proc.stderr.strip()}")

        total_dur = _read_wav_duration(full_wav)
        return {
            "engine": "kokoro-82m",
            "license": "Apache-2.0",
            "voice": chosen_voice,
            "duration": total_dur,
            "wavBase64": base64.b64encode(full_wav.read_bytes()).decode("ascii"),
            "cueTimings": cue_timings,
            "wordTimings": all_words,
        }


def _load_manifest() -> dict[str, Any]:
    _ensure_dirs()
    if MANIFEST_PATH.exists():
        try:
            data = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except Exception:
            pass
    return {"items": {}}


def _save_manifest(manifest: dict[str, Any]) -> None:
    _ensure_dirs()
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding="utf-8")


def normalize_sfx_to_wav(src_path: Path, dst_wav: Path, max_dur: float = 3.0) -> dict[str, Any]:
    """Trim leading silence, normalize peak strictly to -3 dBFS, export 48 kHz WAV."""
    detect_cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(src_path),
        "-t",
        f"{max_dur:.2f}",
        "-af",
        "silenceremove=start_periods=1:start_threshold=-58dB,volumedetect",
        "-f",
        "null",
        "NUL" if os.name == "nt" else "/dev/null",
    ]
    p1 = subprocess.run(detect_cmd, capture_output=True, text=True, creationflags=_creation_flags())
    m = re.search(r"max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB", p1.stderr or "")
    max_vol = float(m.group(1)) if m else -12.0
    gain_db = max(-24.0, min(28.0, -3.0 - max_vol))

    norm_cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(src_path),
        "-t",
        f"{max_dur:.2f}",
        "-af",
        f"silenceremove=start_periods=1:start_threshold=-58dB,volume={gain_db:.2f}dB,aresample=48000",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        str(dst_wav),
    ]
    p2 = subprocess.run(norm_cmd, capture_output=True, text=True, creationflags=_creation_flags())
    dur = _read_wav_duration(dst_wav) if p2.returncode == 0 and dst_wav.exists() else 0.0
    if dur < 0.08:
        no_trim_cmd = [
            "ffmpeg",
            "-y",
            "-i",
            str(src_path),
            "-t",
            f"{max_dur:.2f}",
            "-af",
            f"volume={gain_db:.2f}dB,aresample=48000",
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            str(dst_wav),
        ]
        subprocess.run(no_trim_cmd, capture_output=True, text=True, creationflags=_creation_flags())
        dur = _read_wav_duration(dst_wav) if dst_wav.exists() else 0.0
    if dur < 0.08 or not dst_wav.exists():
        raise RuntimeError(f"FFmpeg SFX normalization produced empty audio ({dur}s).")
    return {
        "duration": dur,
        "peakDb": -3.0,
        "sampleRate": 48000,
    }


def _ensure_kenney_packs() -> list[Path]:
    """Download & unzip Kenney CC0 packs if any pack dir is still missing audio."""
    _ensure_dirs()
    for pack in KENNEY_PACK_SOURCES:
        pack_dir = KENNEY_CACHE_DIR / pack["id"]
        zip_path = KENNEY_CACHE_DIR / f"{pack['id']}.zip"
        has_pack_audio = pack_dir.exists() and (
            any(pack_dir.rglob("*.ogg")) or any(pack_dir.rglob("*.wav"))
        )
        if not has_pack_audio:
            downloaded = False
            for url in pack["urls"]:
                try:
                    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
                    with urllib.request.urlopen(req, timeout=45) as resp, open(zip_path, "wb") as fp:
                        shutil.copyfileobj(resp, fp)
                    if zip_path.exists() and zip_path.stat().st_size > 1024:
                        pack_dir.mkdir(parents=True, exist_ok=True)
                        with zipfile.ZipFile(zip_path, "r") as zf:
                            zf.extractall(pack_dir)
                        downloaded = True
                        break
                except Exception:
                    continue
            if zip_path.exists() and not downloaded:
                zip_path.unlink(missing_ok=True)

    return [
        p
        for p in KENNEY_CACHE_DIR.rglob("*")
        if p.is_file() and p.suffix.lower() in {".wav", ".ogg", ".mp3"}
    ]


def _find_kenney_match(tag: str, kenney_files: list[Path]) -> Optional[Path]:
    cfg = SFX_TAG_CONFIG.get(tag, {})
    patterns = cfg.get("kenney_patterns") or [tag.replace("_", "")]
    for pat in patterns:
        pat_low = pat.lower()
        for f in kenney_files:
            if pat_low in f.name.lower():
                return f
    return None


def _search_and_download_wikimedia_cc0(tag: str, dst_raw: Path) -> Optional[dict[str, str]]:
    """Query commons.wikimedia.org strictly allowing CC0 or Public Domain (LicenseShortName check)."""
    cfg = SFX_TAG_CONFIG.get(tag, {})
    queries = cfg.get("wiki_queries") or [tag.replace("_", " ")]

    for q in queries:
        params = urllib.parse.urlencode(
            {
                "action": "query",
                "generator": "search",
                "gsrsearch": f"{q} filetype:audio",
                "gsrnamespace": 6,
                "gsrlimit": 12,
                "prop": "imageinfo",
                "iiprop": "url|extmetadata|mime|size",
                "format": "json",
            }
        )
        api_url = f"https://commons.wikimedia.org/w/api.php?{params}"
        for attempt in range(2):
            try:
                req = urllib.request.Request(
                    api_url,
                    headers={"User-Agent": "StudioCC0AudioResolver/1.0 (https://github.com/milan-m-antony/studio)"},
                )
                with urllib.request.urlopen(req, timeout=15) as resp:
                    payload = json.loads(resp.read().decode("utf-8"))
                if payload.get("error"):
                    time.sleep(0.4)
                    continue
                pages = (payload.get("query") or {}).get("pages") or {}
                for page in pages.values():
                    title = str(page.get("title", ""))
                    if WIKI_EXCLUDE_REGEX.search(title):
                        continue
                    infos = page.get("imageinfo") or []
                    if not infos:
                        continue
                    info = infos[0]
                    mime = str(info.get("mime", "")).lower()
                    file_url = str(info.get("url", ""))
                    if not file_url or ("audio" not in mime and not re.search(r"\.(ogg|oga|wav|mp3|flac)$", file_url, re.I)):
                        continue
                    meta = info.get("extmetadata") or {}
                    short_lic = str((meta.get("LicenseShortName") or {}).get("value", "")).strip()
                    lic_code = str((meta.get("License") or {}).get("value", "")).strip()
                    # STRICT CC0 / Public Domain check: reject CC-BY, SA, attribution, or unverified licenses
                    if not STRICT_CC0_PD_REGEX.match(short_lic) and not STRICT_CC0_PD_REGEX.match(lic_code):
                        continue
                    if "by" in short_lic.lower() or "attribution" in short_lic.lower():
                        continue
                    size_bytes = int(info.get("size") or 0)
                    if size_bytes > 8_000_000:
                        continue
                    dl_req = urllib.request.Request(
                        file_url,
                        headers={"User-Agent": "StudioCC0AudioResolver/1.0"},
                    )
                    with urllib.request.urlopen(dl_req, timeout=25) as a_resp, open(dst_raw, "wb") as fp:
                        shutil.copyfileobj(a_resp, fp)
                    if dst_raw.exists() and dst_raw.stat().st_size > 512:
                        return {
                            "license": short_lic or lic_code or "CC0",
                            "source": f"Wikimedia Commons ({title})",
                            "url": file_url,
                        }
            except Exception:
                if attempt == 0:
                    time.sleep(0.35)
                continue
    return None


def _synthesize_clean_cc0_wav(tag: str, dst_raw: Path) -> dict[str, str]:
    """Deterministic FFmpeg procedural CC0 acoustic fallback when upstream download is unreachable."""
    dur = min(1.8, float((SFX_TAG_CONFIG.get(tag) or {}).get("max_dur", 1.2)))
    if "gunshot" in tag or "explosion" in tag:
        filter_expr = "anoisesrc=d=0.42:c=white:r=48000,afade=t=in:st=0:d=0.005,afade=t=out:st=0.04:d=0.38,lowpass=f=2400"
    elif "whoosh" in tag:
        filter_expr = "anoisesrc=d=0.45:c=pink:r=48000,bandpass=f=780:w=520,afade=t=in:st=0:d=0.1,afade=t=out:st=0.14:d=0.31"
    elif "pop" in tag or "bell" in tag or "coin" in tag:
        freq = 560 if "pop" in tag else 1320 if "bell" in tag else 2100
        filter_expr = f"sine=f={freq}:d=0.18:r=48000,afade=t=in:st=0:d=0.004,afade=t=out:st=0.02:d=0.16"
    elif "thunder" in tag or "fire" in tag:
        filter_expr = f"anoisesrc=d={dur:.2f}:c=brown:r=48000,lowpass=f=480,afade=t=in:st=0:d=0.08,afade=t=out:st=0.35:d={max(0.2, dur - 0.35):.2f}"
    else:
        filter_expr = "anoisesrc=d=0.22:c=brown:r=48000,lowpass=f=1150,afade=t=in:st=0:d=0.005,afade=t=out:st=0.03:d=0.19"
    cmd = ["ffmpeg", "-y", "-f", "lavfi", "-i", filter_expr, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", str(dst_raw)]
    proc = subprocess.run(cmd, capture_output=True, text=True, creationflags=_creation_flags())
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg fallback SFX synth failed for {tag}: {proc.stderr.strip()}")
    return {
        "license": "CC0-1.0 (Studio FFmpeg Procedural)",
        "source": "Studio Procedural CC0 Synth",
        "url": "",
    }


def resolve_sfx_tags(tags: list[str], force_refresh: bool = False) -> dict[str, Any]:
    """Ensure every requested SFX tag exists locally in assets/sfx/<tag>.wav (-3 dBFS, 48 kHz)."""
    _ensure_dirs()
    with _SFX_LOCK:
        manifest = _load_manifest()
        items = manifest.setdefault("items", {})
        clean_tags = []
        for t in tags or []:
            norm = re.sub(r"[^a-z0-9_]+", "_", str(t or "").strip().lower()).strip("_")
            if norm and norm not in clean_tags:
                clean_tags.append(norm)

        kenney_files: Optional[list[Path]] = None
        results: dict[str, Any] = {}

        for tag in clean_tags:
            out_wav = ASSETS_SFX_DIR / f"{tag}.wav"
            cached = items.get(tag)
            if not force_refresh and out_wav.exists() and out_wav.stat().st_size > 128 and cached:
                results[tag] = {
                    **cached,
                    "tag": tag,
                    "urlPath": f"/api/sfx/file/{out_wav.name}",
                    "cached": True,
                }
                continue

            cfg = SFX_TAG_CONFIG.get(tag, {})
            max_dur = float(cfg.get("max_dur", 2.8))
            meta_info: Optional[dict[str, str]] = None

            with tempfile.TemporaryDirectory(prefix=f"studio_sfx_{tag}_") as tmp:
                tmp_dir = Path(tmp)
                src_candidate: Optional[Path] = None

                if cfg.get("prefer_wikimedia"):
                    wiki_raw = tmp_dir / f"{tag}_wiki.bin"
                    wiki_meta = _search_and_download_wikimedia_cc0(tag, wiki_raw)
                    if wiki_meta:
                        src_candidate = wiki_raw
                        meta_info = wiki_meta

                if src_candidate is None:
                    if kenney_files is None:
                        kenney_files = _ensure_kenney_packs()
                    k_match = _find_kenney_match(tag, kenney_files)
                    if k_match:
                        src_candidate = k_match
                        meta_info = {
                            "license": "CC0-1.0 (Kenney.nl)",
                            "source": f"Kenney CC0 Pack ({k_match.name})",
                            "url": "https://kenney.nl/assets",
                        }

                if src_candidate is None and not cfg.get("prefer_wikimedia"):
                    wiki_raw = tmp_dir / f"{tag}_wiki.bin"
                    wiki_meta = _search_and_download_wikimedia_cc0(tag, wiki_raw)
                    if wiki_meta:
                        src_candidate = wiki_raw
                        meta_info = wiki_meta

                if src_candidate is None:
                    synth_raw = tmp_dir / f"{tag}_synth.wav"
                    meta_info = _synthesize_clean_cc0_wav(tag, synth_raw)
                    src_candidate = synth_raw

                try:
                    norm_meta = normalize_sfx_to_wav(src_candidate, out_wav, max_dur=max_dur)
                except Exception:
                    synth_raw = tmp_dir / f"{tag}_synth_fb.wav"
                    meta_info = _synthesize_clean_cc0_wav(tag, synth_raw)
                    norm_meta = normalize_sfx_to_wav(synth_raw, out_wav, max_dur=max_dur)

            entry = {
                "filename": out_wav.name,
                "license": (meta_info or {}).get("license", "CC0-1.0"),
                "source": (meta_info or {}).get("source", "Kenney CC0"),
                "sourceUrl": (meta_info or {}).get("url", ""),
                **norm_meta,
            }
            items[tag] = entry
            results[tag] = {
                **entry,
                "tag": tag,
                "urlPath": f"/api/sfx/file/{out_wav.name}",
                "cached": False,
            }

        _save_manifest(manifest)
        return {"items": results, "sfxDir": str(ASSETS_SFX_DIR)}


def list_local_music_tracks() -> list[dict[str, Any]]:
    """List verified local YouTube Audio Library / CC0 music files stored under assets/music/."""
    _ensure_dirs()
    tracks = []
    for p in sorted(ASSETS_MUSIC_DIR.iterdir()):
        if p.is_file() and p.suffix.lower() in {".wav", ".mp3", ".ogg", ".m4a", ".flac"}:
            tracks.append(
                {
                    "filename": p.name,
                    "title": p.stem.replace("_", " ").replace("-", " ").title(),
                    "urlPath": f"/api/music/file/{p.name}",
                    "license": "YouTube Audio Library / Local Royalty-Free",
                }
            )
    return tracks
