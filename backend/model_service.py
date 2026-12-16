"""Commercial-safe automatic 3D .glb Model & Texture Resolver for Studio.

1. Zero-Key CC0 Core:
   - Checks `assets/models/` first for cached `.glb` files and textures.
   - Auto-downloads & unzips official Kenney.nl CC0 packs (Pirate Kit, City Kit, Castle Kit, etc.).
   - Queries Poly Haven's open CC0 API (`https://api.polyhaven.com`) for props and wood/brick/cobblestone textures.
2. Optional `POLY_PIZZA_API_KEY` Search:
   - Reads `POLY_PIZZA_API_KEY` from `.env` or environment.
   - Queries `https://api.poly.pizza/v1.1/search/<keyword>` with `x-auth-token`.
   - Prioritizes CC0 models and writes any CC-BY attribution automatically to `exports/credits.txt`.
"""

from __future__ import annotations

import io
import json
import os
import re
import shutil
import subprocess
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
ASSETS_MODELS_DIR = PROJECT_ROOT / "assets" / "models"
MANIFEST_PATH = ASSETS_MODELS_DIR / "_manifest.json"
EXPORTS_DIR = PROJECT_ROOT / "exports"
CREDITS_PATH = EXPORTS_DIR / "credits.txt"

USER_AGENT = "Studio3DResolver/1.0 (+https://github.com/milan-m-antony/studio)"

# Official Kenney.nl CC0 3D asset packs (GLB/FBX zip archives)
KENNEY_CC0_PACKS: dict[str, dict[str, Any]] = {
    "pirate_kit": {
        "name": "Kenney Pirate Kit",
        "url": "https://kenney.nl/media/pages/assets/pirate-kit/91933d3a9f-1677667093/kenney_pirate-kit.zip",
        "tags": ["pirate", "ship", "cannon", "barrel", "chest", "sword", "anchor", "palm", "flag"],
    },
    "city_kit": {
        "name": "Kenney City Kit (Commercial)",
        "url": "https://kenney.nl/media/pages/assets/city-kit-commercial/95f7510f7d-1677662010/kenney_city-kit-commercial.zip",
        "tags": ["city", "building", "street", "shop", "sign", "lamp", "bench"],
    },
    "castle_kit": {
        "name": "Kenney Castle Kit",
        "url": "https://kenney.nl/media/pages/assets/castle-kit/2f9d4fd59e-1677667346/kenney_castle-kit.zip",
        "tags": ["castle", "wall", "tower", "gate", "bridge", "flag", "knight", "stone"],
    },
}

STANDARD_TEXTURES = ("wood", "brick", "cobblestone")


def _load_env_key(key_name: str) -> str:
    val = os.environ.get(key_name, "").strip()
    if val:
        return val
    for env_path in (PROJECT_ROOT / ".env", PROJECT_ROOT / "backend" / ".env"):
        if not env_path.exists():
            continue
        try:
            for line in env_path.read_text(encoding="utf-8", errors="ignore").splitlines():
                stripped = line.strip()
                if not stripped or stripped.startswith("#") or "=" not in stripped:
                    continue
                k, v = stripped.split("=", 1)
                if k.strip() == key_name:
                    return v.strip().strip('"').strip("'")
        except Exception:
            continue
    return ""


def _http_get_bytes(url: str, headers: dict[str, str] | None = None, timeout: int = 20) -> bytes:
    req_headers = {"User-Agent": USER_AGENT}
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, headers=req_headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def _http_get_json(url: str, headers: dict[str, str] | None = None, timeout: int = 15) -> Any:
    raw = _http_get_bytes(url, headers=headers, timeout=timeout)
    return json.loads(raw.decode("utf-8"))


def _slugify(text: str) -> str:
    cleaned = re.sub(r"[^a-z0-9_]+", "_", str(text or "").strip().lower()).strip("_")
    return cleaned or "prop"


def _load_manifest() -> dict[str, Any]:
    ASSETS_MODELS_DIR.mkdir(parents=True, exist_ok=True)
    if MANIFEST_PATH.exists():
        try:
            data = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except Exception:
            pass
    return {"items": {}, "textures": {}, "packs": []}


def _save_manifest(manifest: dict[str, Any]) -> None:
    ASSETS_MODELS_DIR.mkdir(parents=True, exist_ok=True)
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding="utf-8")


def append_cc_by_credit(title: str, author: str, license_name: str, source_url: str) -> bool:
    """Appends a deduplicated CC-BY attribution line to `exports/credits.txt`."""
    if not license_name or "cc0" in license_name.lower() or "public domain" in license_name.lower():
        return False
    EXPORTS_DIR.mkdir(parents=True, exist_ok=True)
    line = f'"{title}" by {author or "Unknown"} ({license_name}) - {source_url}'
    existing = ""
    if CREDITS_PATH.exists():
        existing = CREDITS_PATH.read_text(encoding="utf-8", errors="ignore")
    if line in existing:
        return False
    with CREDITS_PATH.open("a", encoding="utf-8") as fh:
        if existing and not existing.endswith("\n"):
            fh.write("\n")
        fh.write(line + "\n")
    return True


def _scan_local_glb_match(keyword: str) -> dict[str, Any] | None:
    if not ASSETS_MODELS_DIR.exists():
        return None
    tokens = [t for t in _slugify(keyword).split("_") if len(t) >= 2]
    if not tokens:
        return None
    best_path: Path | None = None
    best_score = 0
    for glb_path in ASSETS_MODELS_DIR.rglob("*.glb"):
        stem = glb_path.stem.lower()
        score = sum(2 if tok in stem else 0 for tok in tokens)
        if stem == _slugify(keyword):
            score += 4
        if score > best_score:
            best_score = score
            best_path = glb_path
    if not best_path or best_score <= 0:
        return None
    rel = best_path.relative_to(ASSETS_MODELS_DIR).as_posix()
    return {
        "id": _slugify(best_path.stem),
        "keyword": keyword,
        "file": rel,
        "urlPath": f"/api/models/file/{rel}",
        "source": "local_cache",
        "license": "CC0",
        "author": "Cached",
        "title": best_path.stem,
    }


def download_kenney_pack(pack_id: str, force_refresh: bool = False) -> list[str]:
    """Downloads & extracts `.glb` models from an official Kenney.nl CC0 zip pack."""
    pack = KENNEY_CC0_PACKS.get(pack_id)
    if not pack:
        return []
    target_dir = ASSETS_MODELS_DIR / "kenney" / pack_id
    if target_dir.exists() and not force_refresh and any(target_dir.rglob("*.glb")):
        return [p.relative_to(ASSETS_MODELS_DIR).as_posix() for p in target_dir.rglob("*.glb")]

    target_dir.mkdir(parents=True, exist_ok=True)
    extracted: list[str] = []
    raw_zip = _http_get_bytes(pack["url"], timeout=35)
    with zipfile.ZipFile(io.BytesIO(raw_zip)) as zf:
        for member in zf.namelist():
            if not member.lower().endswith(".glb"):
                continue
            safe_name = Path(member).name
            if not safe_name:
                continue
            out_file = target_dir / safe_name
            out_file.write_bytes(zf.read(member))
            extracted.append(out_file.relative_to(ASSETS_MODELS_DIR).as_posix())
    return extracted


def resolve_polyhaven_model(keyword: str) -> dict[str, Any] | None:
    """Queries Poly Haven's zero-key CC0 API for a matching 3D prop `.glb`."""
    try:
        assets = _http_get_json("https://api.polyhaven.com/assets?t=models")
        if not isinstance(assets, dict):
            return None
        tokens = [t for t in _slugify(keyword).split("_") if len(t) >= 2]
        if not tokens:
            return None
        best_id = None
        best_score = 0
        for asset_id, meta in assets.items():
            hay = " ".join([
                asset_id,
                str(meta.get("name", "")),
                " ".join(meta.get("tags", []) or []),
                " ".join(meta.get("categories", []) or []),
            ]).lower()
            score = sum(2 if tok in hay else 0 for tok in tokens)
            if score > best_score:
                best_score = score
                best_id = asset_id
        if not best_id or best_score <= 0:
            return None

        files_json = _http_get_json(f"https://api.polyhaven.com/files/{urllib.parse.quote(best_id)}")
        glb_url = None
        gltf_block = files_json.get("gltf") if isinstance(files_json, dict) else None
        if isinstance(gltf_block, dict):
            for res in ("1k", "2k", "4k"):
                res_block = gltf_block.get(res)
                if isinstance(res_block, dict) and isinstance(res_block.get("glb"), dict):
                    glb_url = res_block["glb"].get("url")
                    if glb_url:
                        break
        if not glb_url:
            return None

        out_dir = ASSETS_MODELS_DIR / "polyhaven"
        out_dir.mkdir(parents=True, exist_ok=True)
        out_file = out_dir / f"{_slugify(best_id)}.glb"
        if not out_file.exists():
            out_file.write_bytes(_http_get_bytes(glb_url, timeout=30))
        rel = out_file.relative_to(ASSETS_MODELS_DIR).as_posix()
        return {
            "id": _slugify(best_id),
            "keyword": keyword,
            "file": rel,
            "urlPath": f"/api/models/file/{rel}",
            "source": "polyhaven",
            "license": "CC0",
            "author": "Poly Haven",
            "title": str(assets[best_id].get("name") or best_id),
        }
    except Exception:
        return None


def resolve_polyhaven_texture(texture_keyword: str) -> dict[str, Any] | None:
    """Queries Poly Haven's zero-key CC0 API for wood/brick/cobblestone diffuse textures."""
    slug = _slugify(texture_keyword)
    out_dir = ASSETS_MODELS_DIR / "textures"
    cached = out_dir / f"{slug}.jpg"
    if cached.exists():
        rel = cached.relative_to(ASSETS_MODELS_DIR).as_posix()
        return {
            "id": slug,
            "keyword": texture_keyword,
            "file": rel,
            "urlPath": f"/api/models/file/{rel}",
            "source": "polyhaven_cache",
            "license": "CC0",
        }
    try:
        assets = _http_get_json("https://api.polyhaven.com/assets?t=textures")
        if not isinstance(assets, dict):
            return None
        tokens = [t for t in slug.split("_") if len(t) >= 2]
        best_id = None
        best_score = 0
        for asset_id, meta in assets.items():
            hay = " ".join([
                asset_id,
                str(meta.get("name", "")),
                " ".join(meta.get("tags", []) or []),
                " ".join(meta.get("categories", []) or []),
            ]).lower()
            score = sum(2 if tok in hay else 0 for tok in tokens)
            if score > best_score:
                best_score = score
                best_id = asset_id
        if not best_id or best_score <= 0:
            return None

        files_json = _http_get_json(f"https://api.polyhaven.com/files/{urllib.parse.quote(best_id)}")
        tex_url = None
        diff_block = files_json.get("Diffuse") or files_json.get("diff") or {}
        if isinstance(diff_block, dict):
            for res in ("1k", "2k"):
                res_block = diff_block.get(res)
                if isinstance(res_block, dict):
                    jpg_block = res_block.get("jpg") or res_block.get("png")
                    if isinstance(jpg_block, dict) and jpg_block.get("url"):
                        tex_url = jpg_block["url"]
                        break
        if not tex_url:
            return None

        out_dir.mkdir(parents=True, exist_ok=True)
        cached.write_bytes(_http_get_bytes(tex_url, timeout=25))
        rel = cached.relative_to(ASSETS_MODELS_DIR).as_posix()
        return {
            "id": slug,
            "keyword": texture_keyword,
            "file": rel,
            "urlPath": f"/api/models/file/{rel}",
            "source": "polyhaven",
            "license": "CC0",
        }
    except Exception:
        return None


def resolve_poly_pizza_model(keyword: str) -> tuple[dict[str, Any] | None, bool]:
    """Queries Poly Pizza v1.1 API when `POLY_PIZZA_API_KEY` is configured in `.env`.

    Prioritizes CC0 models and appends any CC-BY attribution to `exports/credits.txt`.
    """
    api_key = _load_env_key("POLY_PIZZA_API_KEY")
    if not api_key:
        return None, False
    try:
        q = urllib.parse.quote(keyword.strip())
        url = f"https://api.poly.pizza/v1.1/search/{q}"
        data = _http_get_json(url, headers={"x-auth-token": api_key}, timeout=15)
        results = data.get("results") if isinstance(data, dict) else (data if isinstance(data, list) else [])
        if not isinstance(results, list) or not results:
            return None, False

        def _is_cc0(item: dict[str, Any]) -> bool:
            lic = str(item.get("Licence") or item.get("license") or "").lower()
            return "cc0" in lic or "public domain" in lic

        # Prioritize CC0 over CC-BY
        ordered = sorted(
            [r for r in results if isinstance(r, dict) and r.get("Download")],
            key=lambda r: (0 if _is_cc0(r) else 1, int(r.get("Tri Count") or 999999)),
        )
        if not ordered:
            return None, False

        chosen = ordered[0]
        dl_url = str(chosen.get("Download") or "")
        if not dl_url:
            return None, False
        title = str(chosen.get("Title") or keyword)
        author = str(chosen.get("Creator", {}).get("Username") if isinstance(chosen.get("Creator"), dict) else chosen.get("Author") or "Poly Pizza Creator")
        license_name = str(chosen.get("Licence") or chosen.get("license") or "CC-BY 4.0")
        source_url = str(chosen.get("Link") or f"https://poly.pizza/m/{chosen.get('ID', '')}")

        out_dir = ASSETS_MODELS_DIR / "polypizza"
        out_dir.mkdir(parents=True, exist_ok=True)
        out_file = out_dir / f"{_slugify(title)}.glb"
        if not out_file.exists():
            out_file.write_bytes(_http_get_bytes(dl_url, timeout=30))

        credits_updated = append_cc_by_credit(title, author, license_name, source_url)
        rel = out_file.relative_to(ASSETS_MODELS_DIR).as_posix()
        return (
            {
                "id": _slugify(title),
                "keyword": keyword,
                "file": rel,
                "urlPath": f"/api/models/file/{rel}",
                "source": "poly_pizza",
                "license": license_name,
                "author": author,
                "title": title,
            },
            credits_updated,
        )
    except Exception:
        return None, False


def _match_sculta_recipe(keyword: str) -> str:
    k = _slugify(keyword)
    if any(w in k for w in ("cannon", "howitzer", "mortar")):
        return (
            'barrel = cone(0.24, 0.16, 1.4, segs=24) | rot(90, 0, 0) | move(0, 0, 0.48) | mat("iron", color=(0.24, 0.25, 0.28), metallic=0.85, roughness=0.35)\n'
            'trunnion = cyl(0.08, 0.72, segs=16) | rot(0, 90, 0) | move(0, -0.1, 0.45) | mat("iron", color=(0.2, 0.21, 0.24), metallic=0.8)\n'
            'carriage = box(0.44, 0.7, 0.24) | move(0, -0.12, 0.28) | mat("oak", color=(0.45, 0.28, 0.16), roughness=0.75)\n'
            'wheels = cyl(0.24, 0.1, segs=20) | rot(0, 90, 0) | move(0.28, -0.1, 0.24) | mirror("x") | mat("oak", color=(0.38, 0.24, 0.14), roughness=0.75)\n'
            'cannon = barrel | add(trunnion) | add(carriage) | add(wheels) | align_z0(0)'
        )
    if any(w in k for w in ("rifle", "musket", "gun_barrel", "bent_barrel")):
        return (
            'stock = box(0.09, 0.68, 0.16) | move(0, -0.25, 0.14) | mat("walnut", color=(0.42, 0.24, 0.14), roughness=0.65)\n'
            'receiver = box(0.08, 0.32, 0.12) | move(0, 0.18, 0.19) | mat("steel", color=(0.32, 0.34, 0.38), metallic=0.85, roughness=0.3)\n'
            'bent = arc_tube(center=(0.22, 0.56, 0.19), rx=0.22, rz=0.22, start=-90, end=15, r=0.035) | mat("steel", color=(0.3, 0.32, 0.36), metallic=0.9, roughness=0.25)\n'
            'rifle = stock | add(receiver) | add(bent) | align_z0(0)'
        )
    if "manhole" in k:
        return (
            'disc = cyl(0.45, 0.08, segs=32) | bevel("top_rim", 0.015) | mat("cast_iron", color=(0.26, 0.27, 0.3), metallic=0.8, roughness=0.45)\n'
            'ring = pipe(0.36, 0.31, 0.025) | move(0, 0, 0.04) | mat("cast_iron", color=(0.22, 0.23, 0.26), metallic=0.8)\n'
            'slot = box(0.12, 0.04, 0.05) | move(0.28, 0, 0.03)\n'
            'cover = disc | add(ring) | cut(slot) | align_z0(0)'
        )
    if any(w in k for w in ("mug", "cup", "stein", "beer")):
        return (
            'body = cyl(0.22, 0.46, segs=24) | shell(0.028, open_top=True) | bevel("top_rim", 0.008) | mat("ceramic", color=(0.82, 0.62, 0.25), roughness=0.35)\n'
            'handle = arc_tube(center=(0.22, 0, 0.23), rx=0.11, rz=0.13, start=-85, end=85, r=0.028) | mat("ceramic", color=(0.78, 0.58, 0.22), roughness=0.35)\n'
            'mug = body | add(handle) | align_z0(0)'
        )
    if any(w in k for w in ("window", "porthole", "airplane_window")):
        return (
            'frame = box(0.68, 0.14, 0.86) | bevel("all", 0.03) | mat("cabin", color=(0.82, 0.84, 0.88), roughness=0.4)\n'
            'opening = cyl(0.24, 0.3, segs=24) | rot(90, 0, 0)\n'
            'window = frame | cut(opening) | align_z0(0)'
        )
    if any(w in k for w in ("furnace", "oven", "kiln", "stove")):
        return (
            'body = box(0.95, 0.85, 1.05) | mat("brick", color=(0.56, 0.25, 0.2), roughness=0.8)\n'
            'firebox = box(0.46, 0.65, 0.42) | move(0, -0.22, 0.34)\n'
            'chimney = cyl(0.14, 0.55, segs=16) | move(0, 0, 0.78) | mat("iron", color=(0.22, 0.22, 0.25), metallic=0.8)\n'
            'furnace = body | cut(firebox) | add(chimney) | align_z0(0)'
        )
    # Generic mechanical crate/block fallback
    return (
        'base = box(0.7, 0.7, 0.7) | bevel("all", 0.03) | mat("metal", color=(0.52, 0.55, 0.6), metallic=0.65, roughness=0.4)\n'
        'bore = cyl(0.18, 0.8, segs=20)\n'
        'prop = base | cut(bore) | align_z0(0)'
    )


def generate_sculta_prop(
    keyword: str,
    sculta_code: str | None = None,
    include_svg: bool = True,
    force_refresh: bool = False,
) -> dict[str, Any] | None:
    """Runs Sculta-3D (`npx sculta-3d@0.4.7 eval --strict`) to export a watertight `.glb` + optional `.svg` blueprint."""
    slug = _slugify(keyword)
    out_dir = ASSETS_MODELS_DIR / "sculta"
    out_dir.mkdir(parents=True, exist_ok=True)
    glb_path = out_dir / f"{slug}.glb"
    svg_path = out_dir / f"{slug}.svg"

    if not force_refresh and glb_path.exists() and glb_path.stat().st_size > 0:
        rel_glb = glb_path.relative_to(ASSETS_MODELS_DIR).as_posix()
        meta: dict[str, Any] = {
            "id": slug,
            "keyword": keyword,
            "file": rel_glb,
            "urlPath": f"/api/models/file/{rel_glb}",
            "source": "sculta_3d",
            "license": "CC0",
            "author": "Sculta-3D",
            "title": keyword,
        }
        if svg_path.exists() and svg_path.stat().st_size > 0:
            rel_svg = svg_path.relative_to(ASSETS_MODELS_DIR).as_posix()
            meta["svgUrlPath"] = f"/api/models/file/{rel_svg}"
        return meta

    npx_bin = shutil.which("npx.cmd") or shutil.which("npx") or "npx.cmd"
    code = (sculta_code or "").strip() or _match_sculta_recipe(keyword)
    cmd = [npx_bin, "-y", "sculta-3d@0.4.7", "eval", "--strict", "--out", str(glb_path)]
    if include_svg:
        cmd.extend(["--draw", str(svg_path)])

    try:
        proc = subprocess.run(
            cmd,
            input=code,
            text=True,
            capture_output=True,
            timeout=45,
            check=False,
        )
        if proc.returncode != 0 or not glb_path.exists() or glb_path.stat().st_size == 0:
            return None
        rel_glb = glb_path.relative_to(ASSETS_MODELS_DIR).as_posix()
        meta = {
            "id": slug,
            "keyword": keyword,
            "file": rel_glb,
            "urlPath": f"/api/models/file/{rel_glb}",
            "source": "sculta_3d",
            "license": "CC0",
            "author": "Sculta-3D",
            "title": keyword,
            "watertight": "WT=ok" in (proc.stdout or ""),
        }
        if include_svg and svg_path.exists() and svg_path.stat().st_size > 0:
            rel_svg = svg_path.relative_to(ASSETS_MODELS_DIR).as_posix()
            meta["svgUrlPath"] = f"/api/models/file/{rel_svg}"
        return meta
    except Exception:
        return None


def resolve_models_and_textures(
    keywords: list[str],
    textures: list[str] | None = None,
    packs: list[str] | None = None,
    force_refresh: bool = False,
    sculta_codes: dict[str, str] | None = None,
    include_svg: bool = True,
) -> dict[str, Any]:
    """Resolves 3D `.glb` props and CC0 textures into `assets/models/`."""
    manifest = _load_manifest()
    items_map: dict[str, Any] = manifest.setdefault("items", {})
    tex_map: dict[str, Any] = manifest.setdefault("textures", {})
    packs_done: list[str] = manifest.setdefault("packs", [])
    credits_updated = False

    # 1. Optional Kenney pack bootstrap
    for pack_id in packs or []:
        if pack_id in KENNEY_CC0_PACKS and (force_refresh or pack_id not in packs_done):
            try:
                files = download_kenney_pack(pack_id, force_refresh=force_refresh)
                if files and pack_id not in packs_done:
                    packs_done.append(pack_id)
            except Exception:
                pass

    # 2. Resolve prop keywords: assets/models/ -> Poly Haven CC0 -> Poly Pizza (if key in .env)
    resolved_items: dict[str, Any] = {}
    for raw_kw in keywords:
        kw = str(raw_kw or "").strip()
        if not kw:
            continue
        key = _slugify(kw)
        if not force_refresh and key in items_map:
            cached_path = ASSETS_MODELS_DIR / str(items_map[key].get("file", ""))
            if cached_path.exists():
                resolved_items[kw] = items_map[key]
                continue

        local_hit = None if force_refresh else _scan_local_glb_match(kw)
        if local_hit:
            items_map[key] = local_hit
            resolved_items[kw] = local_hit
            continue

        ph_hit = resolve_polyhaven_model(kw)
        if ph_hit:
            items_map[key] = ph_hit
            resolved_items[kw] = ph_hit
            continue

        pp_hit, pp_cred = resolve_poly_pizza_model(kw)
        if pp_hit:
            items_map[key] = pp_hit
            resolved_items[kw] = pp_hit
            credits_updated = credits_updated or pp_cred
            continue

        sculta_code = (sculta_codes or {}).get(kw) or (sculta_codes or {}).get(key)
        sc_hit = generate_sculta_prop(kw, sculta_code=sculta_code, include_svg=include_svg, force_refresh=force_refresh)
        if sc_hit:
            items_map[key] = sc_hit
            resolved_items[kw] = sc_hit

    # 3. Resolve textures (wood, brick, cobblestone, etc.) via Poly Haven CC0
    resolved_textures: dict[str, Any] = {}
    for raw_tex in textures or []:
        tk = str(raw_tex or "").strip()
        if not tk:
            continue
        t_key = _slugify(tk)
        if not force_refresh and t_key in tex_map:
            cached_tex = ASSETS_MODELS_DIR / str(tex_map[t_key].get("file", ""))
            if cached_tex.exists():
                resolved_textures[tk] = tex_map[t_key]
                continue
        tex_hit = resolve_polyhaven_texture(tk)
        if tex_hit:
            tex_map[t_key] = tex_hit
            resolved_textures[tk] = tex_hit

    _save_manifest(manifest)
    return {
        "items": resolved_items,
        "textures": resolved_textures,
        "packs": packs_done,
        "creditsUpdated": credits_updated,
        "polyPizzaEnabled": bool(_load_env_key("POLY_PIZZA_API_KEY")),
    }


def list_cached_models() -> dict[str, Any]:
    manifest = _load_manifest()
    glb_files = (
        [p.relative_to(ASSETS_MODELS_DIR).as_posix() for p in ASSETS_MODELS_DIR.rglob("*.glb")]
        if ASSETS_MODELS_DIR.exists()
        else []
    )
    return {
        "models": manifest.get("items", {}),
        "textures": manifest.get("textures", {}),
        "packs": manifest.get("packs", []),
        "files": glb_files,
        "polyPizzaEnabled": bool(_load_env_key("POLY_PIZZA_API_KEY")),
    }
