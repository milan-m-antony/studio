import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SYNONYM_TABLE } from '../src/procedural/director/assetSelector.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MODELS_ROOT = path.resolve(__dirname, '../public/models');
const OUT_MANIFEST = path.join(MODELS_ROOT, '_manifest.json');

const KIT_META = {
  castle: { category: 'castle', genre: 'historical', source: 'Kenney.nl Castle Kit (2.0)', licence: 'CC0-1.0' },
  city: { category: 'town', genre: 'modern', source: 'Kenney.nl City Builder Starter Kit (CC0 models)', licence: 'CC0-1.0' },
  car: { category: 'vehicle', genre: 'modern', source: 'Kenney.nl Car Kit (3.1)', licence: 'CC0-1.0' },
  furniture: { category: 'interior', genre: 'modern', source: 'Kenney.nl Furniture Kit (CC0)', licence: 'CC0-1.0' },
  nature: { category: 'nature', genre: 'general', source: 'Kenney.nl Nature Kit (CC0)', licence: 'CC0-1.0' },
  'city-suburban': { category: 'town', genre: 'modern', source: 'Kenney.nl City Kit Suburban (CC0)', licence: 'CC0-1.0' },
  'city-commercial': { category: 'town', genre: 'modern', source: 'Kenney.nl City Kit Commercial (CC0)', licence: 'CC0-1.0' },
  'city-roads': { category: 'street', genre: 'modern', source: 'Kenney.nl City Kit Roads (CC0)', licence: 'CC0-1.0' },
  'fantasy-town': { category: 'town', genre: 'historical', source: 'Kenney.nl Fantasy Town Kit (CC0)', licence: 'CC0-1.0' },
  pirate: { category: 'props', genre: 'historical', source: 'Kenney.nl Pirate Kit (CC0)', licence: 'CC0-1.0' },
  survival: { category: 'props', genre: 'general', source: 'Kenney.nl Survival Kit (CC0)', licence: 'CC0-1.0' },
  factory: { category: 'science', genre: 'industrial', source: 'Kenney.nl Factory / Conveyor Kit (CC0)', licence: 'CC0-1.0' },
};

function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * Computes [footprintX, footprintZ] and heightY directly from GLB POSITION accessor min/max bounds.
 */
function readGlbBoundingBox(filePath) {
  try {
    const buf = fs.readFileSync(filePath);
    if (buf.length < 20) return null;
    const magic = buf.readUInt32LE(0);
    if (magic !== 0x46546c67) return null; // 'glTF'
    const chunk0Len = buf.readUInt32LE(12);
    const chunk0Type = buf.readUInt32LE(16);
    if (chunk0Type !== 0x4e4f534a || 20 + chunk0Len > buf.length) return null; // 'JSON'
    const gltf = JSON.parse(buf.slice(20, 20 + chunk0Len).toString('utf8'));
    const accessors = Array.isArray(gltf.accessors) ? gltf.accessors : [];
    const meshes = Array.isArray(gltf.meshes) ? gltf.meshes : [];

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let found = false;

    for (const mesh of meshes) {
      for (const prim of mesh.primitives || []) {
        const posIdx = prim?.attributes?.POSITION;
        if (typeof posIdx !== 'number') continue;
        const acc = accessors[posIdx];
        if (!acc || !Array.isArray(acc.min) || !Array.isArray(acc.max)) continue;
        minX = Math.min(minX, Number(acc.min[0]) || 0);
        minY = Math.min(minY, Number(acc.min[1]) || 0);
        minZ = Math.min(minZ, Number(acc.min[2]) || 0);
        maxX = Math.max(maxX, Number(acc.max[0]) || 0);
        maxY = Math.max(maxY, Number(acc.max[1]) || 0);
        maxZ = Math.max(maxZ, Number(acc.max[2]) || 0);
        found = true;
      }
    }

    if (!found) return null;
    return {
      footprintM: [Math.max(0.15, round2(maxX - minX)), Math.max(0.15, round2(maxZ - minZ))],
      heightM: Math.max(0.15, round2(maxY - minY)),
    };
  } catch {
    return null;
  }
}

function collectGlbFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectGlbFiles(full, out);
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.glb')) out.push(full);
  }
  return out;
}

function buildTags(kitFolder, baseName) {
  const words = `${kitFolder} ${baseName}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const tagSet = new Set(words);
  for (const w of words) {
    const syns = SYNONYM_TABLE[w];
    if (Array.isArray(syns)) {
      for (const s of syns) tagSet.add(s);
    }
  }
  if (kitFolder === 'car') tagSet.add('vehicle');
  if (tagSet.has('desk') || tagSet.has('chair') || tagSet.has('bookcase')) {
    tagSet.add('office');
    tagSet.add('school');
  }
  if (tagSet.has('lamp') || tagSet.has('streetlight') || tagSet.has('lightpost')) tagSet.add('lamp');
  if (tagSet.has('bridge')) {
    tagSet.add('crossing');
    tagSet.add('span');
    tagSet.add('river');
  }
  if (kitFolder === 'factory') {
    tagSet.add('science');
    tagSet.add('lab');
    tagSet.add('workshop');
  }
  return Array.from(tagSet);
}

const CAR_PART_SKIP_RE = /^(wheel-|debris-|spoiler-|door-|hood-|bumper-|window-|roof-|tire-)/i;

export function buildModelManifest() {
  const files = collectGlbFiles(MODELS_ROOT).sort();
  const entries = [];
  const seenIds = new Set();

  for (const absFile of files) {
    const rel = path.relative(MODELS_ROOT, absFile).replace(/\\/g, '/');
    const parts = rel.split('/');
    const kitFolder = parts.length > 1 ? parts[0] : 'misc';
    const fileName = parts[parts.length - 1];
    const baseName = fileName.replace(/\.glb$/i, '');

    if (kitFolder === 'car' && CAR_PART_SKIP_RE.test(baseName)) continue;

    const id = `${kitFolder}_${baseName}`.replace(/[^a-z0-9]+/gi, '_').toLowerCase();
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const meta = KIT_META[kitFolder] || {
      category: 'props',
      genre: 'general',
      source: `Kenney.nl ${kitFolder} (CC0)`,
      licence: 'CC0-1.0',
    };

    const bbox = readGlbBoundingBox(absFile) || { footprintM: [1.0, 1.0], heightM: 1.0 };

    entries.push({
      id,
      file: `/models/${rel}`,
      tags: buildTags(kitFolder, baseName),
      category: meta.category,
      genre: meta.genre,
      footprintM: bbox.footprintM,
      heightM: bbox.heightM,
      licence: meta.licence,
      source: meta.source,
    });
  }

  fs.writeFileSync(OUT_MANIFEST, JSON.stringify(entries, null, 2));
  return entries;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const entries = buildModelManifest();
  const byCategory = {};
  for (const e of entries) {
    byCategory[e.category] = (byCategory[e.category] || 0) + 1;
  }
  console.log(`Built _manifest.json with ${entries.length} CC0 models:`, byCategory);
}
