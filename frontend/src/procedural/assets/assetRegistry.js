/**
 * Structured Asset Metadata & Persistent Folder-Card Asset Registry.
 * Built-in procedural assets, custom-created folders/sub-categories, and user-created
 * Sandbox assets share one unified schema across Stage, Folder Library, Sandbox & AI Director.
 */

const STORAGE_KEY = 'studio_asset_library_v1';
const FOLDERS_STORAGE_KEY = 'studio_custom_folders_v1';
const RAG_REF_STORAGE_KEY = 'studio_rag_ref_ids_v1';
const DELETED_BUILTIN_KEY = 'studio_deleted_builtin_assets_v1';
const STORY_PACKS_STORAGE_KEY = 'studio_story_packs_v1';

export const MAX_ASSETS_PER_FOLDER = 10;

export const ASSET_CATEGORIES = [
  'Characters',
  'NPCs',
  'Animals',
  'Companions',
  'Mounts',
  'Vehicles',
  'Weapons',
  'Tools',
  'Costumes',
  'Packs & Gear',
  'Lighting',
  'Props',
  'Backgrounds',
  'Worlds',
  'Effects',
  'Overlays',
];

export function parseBaseCategoryName(folderName) {
  const raw = String(folderName || '').trim();
  if (!raw) return '';
  return raw.replace(/\s+#\d+(?:\s*\([^)]*\))?$/i, '').trim();
}

export function partitionCategoryIntoSets(category, items, maxPerFolder = MAX_ASSETS_PER_FOLDER) {
  const list = Array.isArray(items) ? items : [];
  if (list.length <= maxPerFolder) {
    return [{ folderName: category, baseCategory: category, setIndex: 1, items: list }];
  }
  const sets = [];
  for (let i = 0; i < list.length; i += maxPerFolder) {
    const chunk = list.slice(i, i + maxPerFolder);
    const setIndex = Math.floor(i / maxPerFolder) + 1;
    const subCounts = new Map();
    for (const item of chunk) {
      const sub = String(item?.subCategory || '').trim();
      if (sub && sub.toLowerCase() !== 'custom') {
        subCounts.set(sub, (subCounts.get(sub) || 0) + 1);
      }
    }
    const topSub = Array.from(subCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
    const folderName = topSub && subCounts.size > 1 ? `${category} #${setIndex} (${topSub})` : `${category} #${setIndex}`;
    sets.push({ folderName, baseCategory: category, setIndex, items: chunk });
  }
  return sets;
}

export const ASSET_ROLES = ['equipment', 'character', 'background', 'overlay'];

export const BUILTIN_ASSETS = [
  {
    id: 'horse',
    name: 'Horse',
    category: 'Companions & Mounts',
    subCategory: 'Mounts',
    tags: ['horse', 'ride', 'riding', 'steed', 'mount', 'travel'],
    gripType: 'mount',
    anchor: 'saddleWorld',
    supportedActions: ['Travel', 'Trot', 'Approach', 'Stand'],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Articulated mount with reins and dismount beat in Scene 1.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'horse',
  },
  {
    id: 'dog_companion',
    name: 'Dog Companion',
    category: 'Companions & Mounts',
    subCategory: 'Companions',
    tags: ['dog', 'puppy', 'hound', 'companion', 'pet', 'bark'],
    gripType: 'companion',
    anchor: 'groundWorld',
    supportedActions: ['Walk', 'Trot', 'Spot', 'Stand'],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Bounds ahead on the trail, alerts at 3.8s, and celebrates rescue.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'dog',
  },
  {
    id: 'lantern',
    name: 'Lantern',
    category: 'Lighting & Props',
    subCategory: 'Hand Lamps',
    tags: ['lantern', 'lamp', 'light', 'glow', 'flame', 'torch'],
    gripType: 'single_hand',
    anchor: 'handWorld',
    supportedActions: ['Travel', 'Walk', 'Trot', 'Reach', 'Stand'],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Swinging brass lantern casting dynamic radial illumination.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'lantern',
  },
  {
    id: 'backpack',
    name: 'Backpack',
    category: 'Packs & Gear',
    subCategory: 'Backpacks',
    tags: ['backpack', 'pack', 'rucksack', 'bag', 'travel'],
    gripType: 'back_pack',
    anchor: 'torsoWorld',
    supportedActions: [],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Field traveler backpack mounted on the helper spine rig.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'backpack',
  },
  {
    id: 'dropped_gear',
    name: 'Dropped Gear',
    category: 'Packs & Gear',
    subCategory: 'Ground Props',
    tags: ['dropped gear', 'gear', 'satchel', 'staff', 'stick'],
    gripType: 'ground_prop',
    anchor: 'groundWorld',
    supportedActions: [],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Walking staff and satchel resting beside the fallen figure.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'dropped_gear',
  },
  {
    id: 'field_shotgun',
    name: 'Ranger Shotgun',
    category: 'Weapons & Tools',
    subCategory: 'Firearms',
    tags: ['shotgun', 'rifle', 'gun', 'weapon', 'aim', 'fire'],
    gripType: 'two_hand_rifle',
    anchor: 'primaryGrip',
    supportedActions: ['Aim', 'Fire'],
    moods: ['horror', 'forest_calm'],
    description: 'Two-handed pump shotgun aligned between primaryGrip, supportGrip, and muzzlePoint.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'shotgun',
  },
  {
    id: 'ranger_hat',
    name: 'Ranger Hat',
    category: 'Costumes',
    subCategory: 'Headwear',
    tags: ['hat', 'ranger', 'cap', 'headwear', 'costume'],
    gripType: 'headwear',
    anchor: 'headWorld',
    supportedActions: [],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Wide-brim forest ranger hat fitted to headWorld.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'ranger_hat',
  },
  {
    id: 'explorer_scarf',
    name: 'Explorer Scarf',
    category: 'Costumes',
    subCategory: 'Outerwear',
    tags: ['scarf', 'cloak', 'coat', 'cape', 'costume'],
    gripType: 'outerwear',
    anchor: 'torsoWorld',
    supportedActions: [],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Wind-animated scarf draped from the shoulder collar.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'explorer_scarf',
  },
  {
    id: 'longbow',
    name: 'Recurve Longbow',
    category: 'Weapons & Tools',
    subCategory: 'Bows',
    tags: ['bow', 'arrow', 'longbow', 'archery', 'ranger', 'quiver'],
    gripType: 'two_hand_rifle',
    anchor: 'supportGrip',
    supportedActions: ['Draw', 'Aim', 'Fire'],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Flexing recurve longbow with nocked arrow, string draw, and impact burst.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'longbow',
  },
  {
    id: 'forest_ranger',
    name: 'Forest Ranger',
    assetRole: 'character',
    category: 'Characters & NPCs',
    subCategory: 'Heroes',
    tags: ['ranger', 'hero', 'hooded', 'traveler', 'character'],
    gripType: 'companion',
    anchor: 'groundWorld',
    supportedActions: ['Idle', 'Walk', 'Jump', 'Run', 'Sit', 'Crouch'],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Default hooded forest ranger rig with articulated cloak and scarf.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'ranger',
  },
  {
    id: 'shadow_beast',
    name: 'Shadow Beast',
    assetRole: 'character',
    category: 'Characters & NPCs',
    subCategory: 'Creatures',
    tags: ['beast', 'monster', 'creature', 'snarl', 'claw'],
    gripType: 'companion',
    anchor: 'groundWorld',
    supportedActions: ['Idle', 'Walk', 'Attack'],
    moods: ['horror', 'forest_calm', 'fantasy'],
    description: 'Horned shadow predator with glowing eyes and claw slash.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'beast',
  },
  {
    id: 'spectral_ghost',
    name: 'Spectral Ghost',
    assetRole: 'character',
    category: 'Characters & NPCs',
    subCategory: 'Spirits',
    tags: ['ghost', 'phantom', 'spirit', 'wraith', 'wisp'],
    gripType: 'companion',
    anchor: 'groundWorld',
    supportedActions: ['Idle', 'Float', 'Haunt'],
    moods: ['horror', 'fantasy'],
    description: 'Floating spectral wraith with glowing aura and wisps.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'ghost',
  },
  {
    id: 'bg_forest',
    name: 'Forest Night',
    assetRole: 'background',
    category: 'Backgrounds & Worlds',
    subCategory: 'Forests',
    tags: ['forest', 'trees', 'moon', 'night', 'woods', 'nature'],
    gripType: 'ground_prop',
    anchor: 'groundWorld',
    supportedActions: ['Static', 'Slow Pan', 'Fast Pan'],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Default multi-layer parallax pine forest with moonbeam and hills.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'bg_forest',
  },
  {
    id: 'bg_arena',
    name: 'Fighting Arena',
    assetRole: 'background',
    category: 'Backgrounds & Worlds',
    subCategory: 'Arenas',
    tags: ['arena', 'combat', 'dojo', 'fight', 'ring'],
    gripType: 'ground_prop',
    anchor: 'groundWorld',
    supportedActions: ['Static', 'Slow Pan', 'Fast Pan'],
    moods: ['horror', 'forest_calm'],
    description: 'Default dramatic combat arena backdrop with spotlight beams.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'bg_arena',
  },
  {
    id: 'bg_cyber',
    name: 'Cyber City',
    assetRole: 'background',
    category: 'Backgrounds & Worlds',
    subCategory: 'Sci-Fi',
    tags: ['cyber', 'neon', 'city', 'futuristic', 'sci-fi'],
    gripType: 'ground_prop',
    anchor: 'groundWorld',
    supportedActions: ['Static', 'Slow Pan', 'Fast Pan'],
    moods: ['fantasy', 'horror'],
    description: 'Default neon cybernetic skyline backdrop.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'bg_cyber',
  },
  {
    id: 'bg_cosmic',
    name: 'Cosmic Void',
    assetRole: 'background',
    category: 'Backgrounds & Worlds',
    subCategory: 'Space',
    tags: ['cosmic', 'space', 'galaxy', 'stars', 'nebula'],
    gripType: 'ground_prop',
    anchor: 'groundWorld',
    supportedActions: ['Static', 'Slow Pan', 'Fast Pan'],
    moods: ['fantasy', 'forest_calm'],
    description: 'Default deep-space starfield and nebula horizon.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'bg_cosmic',
  },
  {
    id: 'fx_fireflies',
    name: 'Firefly Spores',
    assetRole: 'overlay',
    category: 'Effects & Overlays',
    subCategory: 'Atmosphere',
    tags: ['fireflies', 'spores', 'particles', 'glow', 'overlay'],
    gripType: 'ground_prop',
    anchor: 'groundWorld',
    supportedActions: ['Drift', 'Pulse'],
    moods: ['forest_calm', 'fantasy'],
    description: 'Drifting golden fireflies and luminous forest spores.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'fx_fireflies',
  },
  {
    id: 'fx_rain',
    name: 'Cinematic Rain',
    assetRole: 'overlay',
    category: 'Effects & Overlays',
    subCategory: 'Weather',
    tags: ['rain', 'storm', 'weather', 'drops', 'overlay'],
    gripType: 'ground_prop',
    anchor: 'groundWorld',
    supportedActions: ['Light', 'Storm'],
    moods: ['horror', 'forest_calm'],
    description: 'Slanted rain streaks with ground splash ripples.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'fx_rain',
  },
  {
    id: 'prop_wooden_ladder',
    name: 'Wooden Ladder',
    assetRole: 'equipment',
    category: 'Packs & Gear',
    subCategory: 'Ground Props',
    tags: ['ladder', 'climb', 'wood', 'rescue', 'escape', 'steps'],
    gripType: 'ground_prop',
    anchor: 'groundWorld',
    supportedActions: [],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Detailed oak climbing ladder with grain shading and metal brackets.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    drawCode: `// Detailed Wooden Ladder (origin 0,0 = ground base)
// @actions: none
ctx.save();
ctx.rotate(-0.14);
const h = 68 * scale;
const w = 18 * scale;
ctx.lineCap = 'round';
ctx.lineJoin = 'round';
// Rungs with shadow + highlight
for (let i = 1; i <= 5; i++) {
  const ry = -i * (h / 6);
  ctx.fillStyle = '#78350f';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.4 * scale;
  ctx.beginPath();
  ctx.roundRect(-w * 0.5, ry - 2.2 * scale, w, 4.4 * scale, 1.5 * scale);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#b45309';
  ctx.fillRect(-w * 0.44, ry - 1.4 * scale, w * 0.88, 1.4 * scale);
}
// Left & Right side rails
for (const sx of [-w * 0.52, w * 0.52 - 3.6 * scale]) {
  const railGrad = ctx.createLinearGradient(sx, -h, sx + 3.6 * scale, 0);
  railGrad.addColorStop(0, '#b45309');
  railGrad.addColorStop(0.5, '#92400e');
  railGrad.addColorStop(1, '#451a03');
  ctx.fillStyle = railGrad;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.5 * scale;
  ctx.beginPath();
  ctx.roundRect(sx, -h, 3.6 * scale, h, 1.6 * scale);
  ctx.fill();
  ctx.stroke();
  // Iron bracket
  ctx.fillStyle = '#64748b';
  ctx.fillRect(sx - 0.3 * scale, -h * 0.82, 4.2 * scale, 3 * scale);
}
ctx.restore();`,
  },
  {
    id: 'prop_campfire',
    name: 'Campfire',
    assetRole: 'equipment',
    category: 'Lighting & Props',
    subCategory: 'Fires',
    tags: ['campfire', 'fire', 'flame', 'camp', 'warm', 'embers', 'bonfire'],
    gripType: 'ground_prop',
    anchor: 'groundWorld',
    supportedActions: ['Idle', 'Blaze'],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Layered campfire with stone ring, charred logs, flickering flames, and rising embers.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    drawCode: `// Detailed Campfire (origin 0,0 = ground center)
// @actions: Idle, Blaze
const boost = action === 'blaze' ? 1.35 : 1.0;
const flick = Math.sin(t * 9.5) * 2.4 * scale;
ctx.save();
// Warm ground glow
const glow = ctx.createRadialGradient(0, -14 * scale, 2 * scale, 0, -14 * scale, 42 * scale * boost);
glow.addColorStop(0, 'rgba(251, 146, 60, 0.55)');
glow.addColorStop(0.5, 'rgba(245, 158, 11, 0.2)');
glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
ctx.fillStyle = glow;
ctx.beginPath();
ctx.arc(0, -14 * scale, 42 * scale * boost, 0, Math.PI * 2);
ctx.fill();
// Stone ring
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.3 * scale;
for (let i = 0; i < 6; i++) {
  const sx = (-15 + i * 6) * scale;
  ctx.fillStyle = i % 2 === 0 ? '#475569' : '#334155';
  ctx.beginPath();
  ctx.ellipse(sx, -1.5 * scale, 4.2 * scale, 2.6 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}
// Crossed logs
for (const ang of [-0.28, 0.28]) {
  ctx.save();
  ctx.translate(0, -5 * scale);
  ctx.rotate(ang);
  ctx.fillStyle = '#451a03';
  ctx.beginPath();
  ctx.roundRect(-14 * scale, -2.6 * scale, 28 * scale, 5.2 * scale, 2 * scale);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
// Outer orange flame
ctx.fillStyle = '#f97316';
ctx.beginPath();
ctx.moveTo(-10 * scale, -6 * scale);
ctx.quadraticCurveTo(-12 * scale, -22 * scale, flick * 0.6, -34 * scale * boost);
ctx.quadraticCurveTo(12 * scale, -22 * scale, 10 * scale, -6 * scale);
ctx.closePath();
ctx.fill();
// Inner bright yellow core
ctx.fillStyle = '#fde047';
ctx.beginPath();
ctx.moveTo(-5.5 * scale, -6 * scale);
ctx.quadraticCurveTo(-6 * scale, -16 * scale, -flick * 0.4, -24 * scale * boost);
ctx.quadraticCurveTo(6 * scale, -16 * scale, 5.5 * scale, -6 * scale);
ctx.closePath();
ctx.fill();
// Rising embers
for (let i = 0; i < 5; i++) {
  const ey = -18 * scale - ((t * 24 + i * 11) % 28) * scale;
  const ex = Math.sin(t * 4 + i * 1.7) * 7 * scale;
  ctx.fillStyle = 'rgba(253, 224, 71, 0.85)';
  ctx.beginPath();
  ctx.arc(ex, ey, 1.3 * scale, 0, Math.PI * 2);
  ctx.fill();
}
ctx.restore();`,
  },
  {
    id: 'prop_treasure_chest',
    name: 'Treasure Chest',
    assetRole: 'equipment',
    category: 'Packs & Gear',
    subCategory: 'Containers',
    tags: ['chest', 'treasure', 'gold', 'crate', 'loot', 'relic', 'box'],
    gripType: 'ground_prop',
    anchor: 'groundWorld',
    supportedActions: ['Idle', 'Open'],
    moods: ['fantasy', 'forest_calm', 'horror'],
    description: 'Iron-banded oak treasure chest with golden clasp and animated opening glow.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    drawCode: `// Detailed Treasure Chest (origin 0,0 = ground base)
// @actions: Idle, Open
const openT = action === 'open' ? 0.5 + 0.5 * Math.sin(t * 3.2) : 0;
ctx.save();
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.5 * scale;
// Treasure glow when open
if (openT > 0.1) {
  const g = ctx.createRadialGradient(0, -16 * scale, 2 * scale, 0, -20 * scale, 26 * scale);
  g.addColorStop(0, 'rgba(253, 224, 71, 0.75)');
  g.addColorStop(1, 'rgba(253, 224, 71, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, -18 * scale, 26 * scale, 0, Math.PI * 2);
  ctx.fill();
}
// Chest base
const bodyGrad = ctx.createLinearGradient(0, -16 * scale, 0, 0);
bodyGrad.addColorStop(0, '#92400e');
bodyGrad.addColorStop(1, '#451a03');
ctx.fillStyle = bodyGrad;
ctx.beginPath();
ctx.roundRect(-16 * scale, -16 * scale, 32 * scale, 16 * scale, 2 * scale);
ctx.fill();
ctx.stroke();
// Iron straps on base
ctx.fillStyle = '#475569';
ctx.fillRect(-11 * scale, -16 * scale, 3.5 * scale, 16 * scale);
ctx.fillRect(7.5 * scale, -16 * scale, 3.5 * scale, 16 * scale);
// Hinged Lid
ctx.save();
ctx.translate(0, -16 * scale);
ctx.rotate(-openT * 0.45);
ctx.fillStyle = '#b45309';
ctx.beginPath();
ctx.moveTo(-16.5 * scale, 0);
ctx.quadraticCurveTo(-16 * scale, -11 * scale, 0, -11 * scale);
ctx.quadraticCurveTo(16 * scale, -11 * scale, 16.5 * scale, 0);
ctx.closePath();
ctx.fill();
ctx.stroke();
// Gold clasp
ctx.fillStyle = '#f5ce4e';
ctx.beginPath();
ctx.roundRect(-3 * scale, -3 * scale, 6 * scale, 6.5 * scale, 1.5 * scale);
ctx.fill();
ctx.stroke();
ctx.restore();
ctx.restore();`,
  },
  {
    id: 'prop_wooden_boat',
    name: 'Wooden Boat',
    assetRole: 'equipment',
    category: 'Companions & Mounts',
    subCategory: 'Vehicles',
    tags: ['boat', 'raft', 'ship', 'river', 'lake', 'oar', 'water'],
    gripType: 'ground_prop',
    anchor: 'groundWorld',
    supportedActions: ['Idle', 'Row'],
    moods: ['forest_calm', 'fantasy', 'horror'],
    description: 'Curved timber rowboat with plank ribs, animated oar, and water bob.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    drawCode: `// Detailed Wooden Boat (origin 0,0 = waterline/ground)
// @actions: Idle, Row
const bob = Math.sin(t * 2.6) * 2.2 * scale;
const tilt = Math.cos(t * 2.2) * 0.035;
ctx.save();
ctx.translate(0, bob);
ctx.rotate(tilt);
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.6 * scale;
// Hull gradient
const hullGrad = ctx.createLinearGradient(0, -16 * scale, 0, 0);
hullGrad.addColorStop(0, '#b45309');
hullGrad.addColorStop(1, '#451a03');
ctx.fillStyle = hullGrad;
ctx.beginPath();
ctx.moveTo(-34 * scale, -14 * scale);
ctx.lineTo(34 * scale, -14 * scale);
ctx.quadraticCurveTo(28 * scale, 0, 18 * scale, 0);
ctx.lineTo(-18 * scale, 0);
ctx.quadraticCurveTo(-28 * scale, 0, -34 * scale, -14 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
// Gunwale trim + seat
ctx.fillStyle = '#d97706';
ctx.beginPath();
ctx.roundRect(-35 * scale, -16 * scale, 70 * scale, 3.5 * scale, 1.5 * scale);
ctx.fill();
ctx.stroke();
// Animated Oar
const rowAng = action === 'row' ? Math.sin(t * 4.5) * 0.45 : Math.sin(t * 1.5) * 0.1;
ctx.save();
ctx.translate(2 * scale, -13 * scale);
ctx.rotate(0.45 + rowAng);
ctx.fillStyle = '#92400e';
ctx.beginPath();
ctx.roundRect(-1.5 * scale, -2 * scale, 3 * scale, 22 * scale, 1 * scale);
ctx.fill();
ctx.stroke();
ctx.fillStyle = '#d97706';
ctx.beginPath();
ctx.ellipse(0, 21 * scale, 3.8 * scale, 7 * scale, 0, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
ctx.restore();
ctx.restore();`,
  },
  {
    id: 'char_forest_wolf',
    name: 'Forest Wolf',
    assetRole: 'character',
    category: 'Characters & NPCs',
    subCategory: 'Creatures',
    tags: ['wolf', 'direwolf', 'hound', 'forest', 'predator', 'pack', 'howl'],
    gripType: 'companion',
    anchor: 'groundWorld',
    supportedActions: ['Idle', 'Walk', 'Run', 'Attack'],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Articulated grey timber wolf with bushy tail, glowing amber eyes, and stride animation.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    drawCode: `// Detailed Forest Wolf (origin 0,0 = ground feet)
// @actions: Idle, Walk, Run, Attack
const isMove = action === 'walk' || action === 'run';
const speed = action === 'run' ? 11 : 6.5;
const stride = isMove ? Math.sin(t * speed) * 8 * scale : 0;
const lunge = action === 'attack' ? Math.max(0, Math.sin(t * 7)) * 8 * scale : 0;
const bob = isMove ? Math.abs(Math.sin(t * speed)) * 2.5 * scale : Math.sin(t * 2.4) * 1 * scale;
ctx.save();
ctx.translate(lunge, 0);
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.5 * scale;
// Bushy tail
ctx.save();
ctx.translate(-16 * scale, -20 * scale - bob);
ctx.rotate(-0.35 + Math.sin(t * 4) * 0.14);
ctx.fillStyle = '#475569';
ctx.beginPath();
ctx.moveTo(0, 0);
ctx.quadraticCurveTo(-12 * scale, -4 * scale, -18 * scale, 4 * scale);
ctx.quadraticCurveTo(-9 * scale, 8 * scale, 0, 3 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
ctx.restore();
// Articulated Legs
ctx.lineCap = 'round';
for (const [lx, ph] of [[-12, 1], [-8, -1], [8, -1], [12, 1]]) {
  ctx.strokeStyle = ph > 0 ? '#64748b' : '#334155';
  ctx.lineWidth = 3.4 * scale;
  ctx.beginPath();
  ctx.moveTo(lx * scale, -17 * scale - bob);
  ctx.lineTo(lx * scale + stride * ph * 0.5, -8 * scale);
  ctx.lineTo(lx * scale + stride * ph, 0);
  ctx.stroke();
}
// Torso + chest ruff
const bodyGrad = ctx.createLinearGradient(0, -28 * scale, 0, -14 * scale);
bodyGrad.addColorStop(0, '#64748b');
bodyGrad.addColorStop(1, '#334155');
ctx.fillStyle = bodyGrad;
ctx.beginPath();
ctx.ellipse(0, -20 * scale - bob, 17 * scale, 7.5 * scale, 0, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
// Head, snout & ears
ctx.save();
ctx.translate(15 * scale, -27 * scale - bob);
ctx.fillStyle = '#475569';
ctx.beginPath();
ctx.moveTo(-6 * scale, 4 * scale);
ctx.lineTo(-4 * scale, -9 * scale);
ctx.lineTo(-1 * scale, -4 * scale);
ctx.lineTo(3 * scale, -10 * scale);
ctx.lineTo(6 * scale, -3 * scale);
ctx.lineTo(13 * scale, 0);
ctx.lineTo(12 * scale, 4 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
// Amber eye
ctx.fillStyle = '#f5ce4e';
ctx.beginPath();
ctx.arc(4 * scale, -2 * scale, 1.5 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.restore();
ctx.restore();`,
  },
  {
    id: 'prop_ancient_door',
    name: 'Ancient Doorway',
    assetRole: 'equipment',
    category: 'Backgrounds & Worlds',
    subCategory: 'Structures',
    tags: ['door', 'gate', 'portal', 'cabin', 'shelter', 'ruin', 'entrance'],
    gripType: 'ground_prop',
    anchor: 'groundWorld',
    supportedActions: ['Idle', 'Open'],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Arched timber and stone doorway with iron hinges and glowing threshold.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    drawCode: `// Detailed Ancient Doorway (origin 0,0 = ground threshold)
// @actions: Idle, Open
const openT = action === 'open' ? 0.85 : 0.08 + 0.05 * Math.sin(t * 2);
ctx.save();
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.6 * scale;
// Stone arch frame
ctx.fillStyle = '#334155';
ctx.beginPath();
ctx.moveTo(-22 * scale, 0);
ctx.lineTo(-22 * scale, -44 * scale);
ctx.arc(0, -44 * scale, 22 * scale, Math.PI, 0);
ctx.lineTo(22 * scale, 0);
ctx.closePath();
ctx.fill();
ctx.stroke();
// Inner glowing portal/threshold
const innerGrad = ctx.createRadialGradient(0, -30 * scale, 2 * scale, 0, -30 * scale, 24 * scale);
innerGrad.addColorStop(0, openT > 0.3 ? 'rgba(56, 189, 248, 0.9)' : 'rgba(245, 206, 78, 0.35)');
innerGrad.addColorStop(1, '#0b0f17');
ctx.fillStyle = innerGrad;
ctx.beginPath();
ctx.moveTo(-15 * scale, 0);
ctx.lineTo(-15 * scale, -42 * scale);
ctx.arc(0, -42 * scale, 15 * scale, Math.PI, 0);
ctx.lineTo(15 * scale, 0);
ctx.closePath();
ctx.fill();
// Wooden door leaf (swings narrower as openT increases)
const leafW = Math.max(3, 30 * (1 - openT * 0.78)) * scale;
ctx.fillStyle = '#78350f';
ctx.beginPath();
ctx.roundRect(-15 * scale, -54 * scale, leafW, 54 * scale, 2 * scale);
ctx.fill();
ctx.stroke();
// Iron hinges + ring handle
ctx.fillStyle = '#94a3b8';
ctx.fillRect(-15 * scale, -44 * scale, leafW * 0.45, 2.5 * scale);
ctx.fillRect(-15 * scale, -14 * scale, leafW * 0.45, 2.5 * scale);
ctx.fillStyle = '#f5ce4e';
ctx.beginPath();
ctx.arc(-15 * scale + leafW * 0.78, -26 * scale, 2.2 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.restore();`,
  },
  {
    id: 'char_clockwork_owl',
    name: 'Clockwork Owl',
    assetRole: 'character',
    category: 'Characters & NPCs',
    subCategory: 'Creatures',
    tags: ['owl', 'clockwork', 'bird', 'mech', 'brass', 'fly'],
    gripType: 'companion',
    anchor: 'groundWorld',
    supportedActions: ['Idle', 'Flap', 'Hunt'],
    moods: ['forest_calm', 'fantasy', 'horror'],
    description: 'Mechanical brass-and-slate owl with articulated flapping wings, gear chest, and glowing cyan optics.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    drawCode: `// Detailed Clockwork Owl (origin 0,0 = ground/perch)
// @actions: Idle, Flap, Hunt
const isFlap = action === 'flap' || action === 'hunt' || action === 'walk';
const hoverY = isFlap ? (-22 + Math.sin(t * 7) * 5) * scale : Math.sin(t * 2.2) * 1.5 * scale;
const wingAng = isFlap ? Math.sin(t * 14) * 0.65 : 0.12;
ctx.save();
ctx.translate(0, hoverY);
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.4 * scale;
// Articulated Brass Wings
for (const side of [-1, 1]) {
  ctx.save();
  ctx.translate(side * 8 * scale, -18 * scale);
  ctx.rotate(side * wingAng);
  const wg = ctx.createLinearGradient(0, 0, side * 16 * scale, 10 * scale);
  wg.addColorStop(0, '#b45309');
  wg.addColorStop(1, '#475569');
  ctx.fillStyle = wg;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(side * 16 * scale, -6 * scale, side * 18 * scale, 8 * scale);
  ctx.lineTo(side * 4 * scale, 10 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
// Armored Body
const bodyG = ctx.createLinearGradient(0, -30 * scale, 0, -4 * scale);
bodyG.addColorStop(0, '#94a3b8');
bodyG.addColorStop(0.6, '#475569');
bodyG.addColorStop(1, '#1e293b');
ctx.fillStyle = bodyG;
ctx.beginPath();
ctx.ellipse(0, -16 * scale, 10 * scale, 13 * scale, 0, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
// Rotating Brass Chest Gear
ctx.save();
ctx.translate(0, -14 * scale);
ctx.rotate(t * 2.2);
ctx.fillStyle = '#f5ce4e';
for (let i = 0; i < 6; i++) {
  ctx.rotate(Math.PI / 3);
  ctx.fillRect(-1.2 * scale, -5.5 * scale, 2.4 * scale, 11 * scale);
}
ctx.beginPath();
ctx.arc(0, 0, 3.6 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
ctx.restore();
// Head & Ear Tufts
ctx.fillStyle = '#64748b';
ctx.beginPath();
ctx.arc(0, -29 * scale, 8.5 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
// Glowing Cyan Lens Eyes
for (const ex of [-3.5, 3.5]) {
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(ex * scale, -29.5 * scale, 3 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#22d3ee';
  ctx.beginPath();
  ctx.arc(ex * scale, -29.5 * scale, 1.7 * scale, 0, Math.PI * 2);
  ctx.fill();
}
// Brass Beak
ctx.fillStyle = '#f5ce4e';
ctx.beginPath();
ctx.moveTo(-2 * scale, -27 * scale);
ctx.lineTo(2 * scale, -27 * scale);
ctx.lineTo(0, -23.5 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
ctx.restore();`,
  },
  {
    id: 'char_armored_knight',
    name: 'Armored Knight',
    assetRole: 'character',
    category: 'Characters & NPCs',
    subCategory: 'Heroes',
    tags: ['knight', 'armor', 'paladin', 'warrior', 'guardian', 'shield'],
    gripType: 'companion',
    anchor: 'groundWorld',
    supportedActions: ['Idle', 'Walk', 'Guard', 'Attack'],
    moods: ['fantasy', 'forest_calm', 'horror'],
    description: 'Steel-plated knight with crimson cape, plumed helm, kite shield, and sword strike.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    drawCode: `// Detailed Armored Knight (origin 0,0 = feet)
// @actions: Idle, Walk, Guard, Attack
const isWalk = action === 'walk' || action === 'run';
const isAttack = action === 'attack' || action === 'slash';
const stride = isWalk ? Math.sin(t * 6.5) * 9 * scale : 0;
const bob = isWalk ? Math.abs(Math.sin(t * 6.5)) * 2.5 * scale : Math.sin(t * 2.2) * 1.2 * scale;
const slash = isAttack ? Math.sin(t * 10) * 0.85 : 0;
ctx.save();
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.5 * scale;
// Flowing Crimson Cape
ctx.fillStyle = '#be123c';
ctx.beginPath();
ctx.moveTo(-5 * scale, -36 * scale - bob);
ctx.quadraticCurveTo(-18 * scale, -18 * scale + Math.sin(t * 4) * 3 * scale, -14 * scale, -4 * scale);
ctx.lineTo(-2 * scale, -6 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
// Greaves / Legs
ctx.lineCap = 'round';
for (const [lx, ph] of [[-4, 1], [4, -1]]) {
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 4.2 * scale;
  ctx.beginPath();
  ctx.moveTo(lx * scale, -18 * scale - bob);
  ctx.lineTo(lx * scale + stride * ph, 0);
  ctx.stroke();
}
// Steel Cuirass
const armorG = ctx.createLinearGradient(-8 * scale, -38 * scale, 8 * scale, -18 * scale);
armorG.addColorStop(0, '#e2e8f0');
armorG.addColorStop(0.5, '#64748b');
armorG.addColorStop(1, '#334155');
ctx.fillStyle = armorG;
ctx.beginPath();
ctx.roundRect(-8 * scale, -38 * scale - bob, 16 * scale, 21 * scale, 3 * scale);
ctx.fill();
ctx.stroke();
// Gold Chest Trim
ctx.fillStyle = '#f5ce4e';
ctx.fillRect(-5 * scale, -32 * scale - bob, 10 * scale, 2.4 * scale);
// Plumed Knight Helm
ctx.fillStyle = '#dc2626';
ctx.beginPath();
ctx.quadraticCurveTo(-8 * scale, -56 * scale - bob, 2 * scale, -53 * scale - bob);
ctx.lineTo(-2 * scale, -47 * scale - bob);
ctx.closePath();
ctx.fill();
ctx.fillStyle = '#94a3b8';
ctx.beginPath();
ctx.roundRect(-6.5 * scale, -50 * scale - bob, 13 * scale, 13 * scale, 4 * scale);
ctx.fill();
ctx.stroke();
ctx.fillStyle = '#0f172a';
ctx.fillRect(-1 * scale, -45 * scale - bob, 7 * scale, 2.5 * scale);
// Sword Arm
ctx.save();
ctx.translate(6 * scale, -33 * scale - bob);
ctx.rotate(-0.4 + slash);
ctx.fillStyle = '#e2e8f0';
ctx.fillRect(0, -1.5 * scale, 22 * scale, 3 * scale);
ctx.strokeRect(0, -1.5 * scale, 22 * scale, 3 * scale);
ctx.fillStyle = '#f5ce4e';
ctx.fillRect(2 * scale, -4.5 * scale, 2.5 * scale, 9 * scale);
ctx.restore();
ctx.restore();`,
  },
  {
    id: 'char_crystal_golem',
    name: 'Crystal Golem',
    assetRole: 'character',
    category: 'Characters & NPCs',
    subCategory: 'Creatures',
    tags: ['golem', 'crystal', 'guardian', 'giant', 'magic', 'stone'],
    gripType: 'companion',
    anchor: 'groundWorld',
    supportedActions: ['Idle', 'Float', 'Slam'],
    moods: ['fantasy', 'horror', 'forest_calm'],
    description: 'Floating basalt guardian with glowing violet-cyan crystal core and orbiting shards.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    drawCode: `// Detailed Crystal Golem (origin 0,0 = ground)
// @actions: Idle, Float, Slam
const isSlam = action === 'slam' || action === 'attack';
const hover = isSlam ? Math.abs(Math.sin(t * 7)) * 12 * scale : Math.sin(t * 2.5) * 4 * scale;
ctx.save();
// Ground shadow
ctx.fillStyle = 'rgba(0,0,0,0.32)';
ctx.beginPath();
ctx.ellipse(0, 0, 18 * scale, 4.5 * scale, 0, 0, Math.PI * 2);
ctx.fill();
ctx.translate(0, -28 * scale - hover);
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.6 * scale;
// Floating Stone Torso
const rockG = ctx.createLinearGradient(0, -22 * scale, 0, 14 * scale);
rockG.addColorStop(0, '#475569');
rockG.addColorStop(1, '#1e293b');
ctx.fillStyle = rockG;
ctx.beginPath();
ctx.moveTo(-15 * scale, -14 * scale);
ctx.lineTo(0, -22 * scale);
ctx.lineTo(15 * scale, -14 * scale);
ctx.lineTo(10 * scale, 12 * scale);
ctx.lineTo(-10 * scale, 12 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
// Glowing Arcane Core
const coreG = ctx.createRadialGradient(0, -4 * scale, 1 * scale, 0, -4 * scale, 12 * scale);
coreG.addColorStop(0, '#ffffff');
coreG.addColorStop(0.4, '#38bdf8');
coreG.addColorStop(1, 'rgba(168, 85, 247, 0)');
ctx.fillStyle = coreG;
ctx.beginPath();
ctx.arc(0, -4 * scale, 12 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = '#22d3ee';
ctx.beginPath();
ctx.moveTo(0, -11 * scale);
ctx.lineTo(5 * scale, -4 * scale);
ctx.lineTo(0, 3 * scale);
ctx.lineTo(-5 * scale, -4 * scale);
ctx.closePath();
ctx.fill();
// Orbiting Floating Fists & Shards
for (const side of [-1, 1]) {
  const fy = Math.sin(t * 3 + side) * 4 * scale + (isSlam ? 10 * scale : 0);
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.roundRect(side * 19 * scale - 5 * scale, -6 * scale + fy, 10 * scale, 13 * scale, 3 * scale);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#a855f7';
  ctx.fillRect(side * 19 * scale - 2 * scale, -2 * scale + fy, 4 * scale, 5 * scale);
}
ctx.restore();`,
  },
  {
    id: 'weapon_crystal_staff',
    name: 'Arcane Crystal Staff',
    assetRole: 'equipment',
    category: 'Weapons & Tools',
    subCategory: 'Staves',
    tags: ['staff', 'wand', 'magic', 'crystal', 'arcane', 'wizard'],
    gripType: 'single_hand',
    anchor: 'primaryGrip',
    supportedActions: ['Idle', 'Cast'],
    moods: ['fantasy', 'forest_calm', 'horror'],
    description: 'Gnarled oak wizard staff crowned with a rotating cyan crystal and orbiting spark motes.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    drawCode: `// Detailed Arcane Crystal Staff (origin 0,0 = primaryGrip)
// @actions: Idle, Cast
const isCast = action === 'cast' || action === 'slash' || action === 'aim';
const pulse = isCast ? 0.9 + 0.1 * Math.sin(t * 10) : 0.55 + 0.25 * Math.sin(t * 3);
ctx.save();
ctx.rotate(-0.22);
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.4 * scale;
// Oak Shaft
const woodG = ctx.createLinearGradient(0, -34 * scale, 0, 18 * scale);
woodG.addColorStop(0, '#92400e');
woodG.addColorStop(1, '#451a03');
ctx.fillStyle = woodG;
ctx.beginPath();
ctx.roundRect(-2 * scale, -32 * scale, 4 * scale, 50 * scale, 2 * scale);
ctx.fill();
ctx.stroke();
// Gold Filigree Collar
ctx.fillStyle = '#f5ce4e';
ctx.beginPath();
ctx.roundRect(-4 * scale, -33 * scale, 8 * scale, 4.5 * scale, 1.5 * scale);
ctx.fill();
ctx.stroke();
// Crystal Glow Aura
const aura = ctx.createRadialGradient(0, -42 * scale, 1 * scale, 0, -42 * scale, (isCast ? 24 : 15) * scale);
aura.addColorStop(0, \`rgba(34, 211, 238, \${pulse})\`);
aura.addColorStop(1, 'rgba(34, 211, 238, 0)');
ctx.fillStyle = aura;
ctx.beginPath();
ctx.arc(0, -42 * scale, 24 * scale, 0, Math.PI * 2);
ctx.fill();
// Faceted Cyan Crystal
ctx.fillStyle = '#22d3ee';
ctx.beginPath();
ctx.moveTo(0, -52 * scale);
ctx.lineTo(6 * scale, -42 * scale);
ctx.lineTo(0, -33 * scale);
ctx.lineTo(-6 * scale, -42 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
// Orbiting Motes
for (let i = 0; i < 3; i++) {
  const a = t * (isCast ? 6 : 2.5) + i * 2.09;
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(Math.cos(a) * 10 * scale, -42 * scale + Math.sin(a) * 5 * scale, 1.4 * scale, 0, Math.PI * 2);
  ctx.fill();
}
ctx.restore();`,
  },
  {
    id: 'weapon_runic_sword',
    name: 'Runic Broadsword',
    assetRole: 'equipment',
    category: 'Weapons & Tools',
    subCategory: 'Melee Blades',
    tags: ['sword', 'blade', 'runic', 'steel', 'melee', 'knight'],
    gripType: 'single_hand',
    anchor: 'primaryGrip',
    supportedActions: ['Idle', 'Slash'],
    moods: ['fantasy', 'forest_calm', 'horror'],
    description: 'Beveled steel broadsword with glowing cyan edge runes and winged gold crossguard.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    drawCode: `// Detailed Runic Broadsword (origin 0,0 = primaryGrip)
// @actions: Idle, Slash
ctx.save();
ctx.rotate(-0.2);
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.4 * scale;
// Pommel & Leather Grip
ctx.fillStyle = '#78350f';
ctx.beginPath();
ctx.roundRect(-7 * scale, -2.4 * scale, 11 * scale, 4.8 * scale, 1.5 * scale);
ctx.fill();
ctx.stroke();
ctx.fillStyle = '#f5ce4e';
ctx.beginPath();
ctx.arc(-8 * scale, 0, 3 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
// Winged Gold Crossguard
ctx.beginPath();
ctx.moveTo(3 * scale, -9 * scale);
ctx.lineTo(7 * scale, -3 * scale);
ctx.lineTo(7 * scale, 3 * scale);
ctx.lineTo(3 * scale, 9 * scale);
ctx.lineTo(2 * scale, 0);
ctx.closePath();
ctx.fill();
ctx.stroke();
// Beveled Steel Blade
const bladeG = ctx.createLinearGradient(6 * scale, -4 * scale, 44 * scale, 4 * scale);
bladeG.addColorStop(0, '#f8fafc');
bladeG.addColorStop(0.5, '#cbd5e1');
bladeG.addColorStop(1, '#64748b');
ctx.fillStyle = bladeG;
ctx.beginPath();
ctx.moveTo(6 * scale, -4 * scale);
ctx.lineTo(38 * scale, -2.5 * scale);
ctx.lineTo(46 * scale, 0);
ctx.lineTo(38 * scale, 2.5 * scale);
ctx.lineTo(6 * scale, 4 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
// Glowing Cyan Runes along fuller
const glowA = 0.55 + 0.4 * Math.sin(t * 4);
ctx.strokeStyle = \`rgba(34, 211, 238, \${glowA.toFixed(2)})\`;
ctx.lineWidth = 1.4 * scale;
ctx.beginPath();
ctx.moveTo(10 * scale, 0);
ctx.lineTo(34 * scale, 0);
ctx.stroke();
ctx.restore();`,
  },
  {
    id: 'weapon_battle_axe',
    name: 'Viking Battle Axe',
    assetRole: 'equipment',
    category: 'Weapons & Tools',
    subCategory: 'Melee Blades',
    tags: ['axe', 'viking', 'battleaxe', 'melee', 'steel', 'warrior'],
    gripType: 'single_hand',
    anchor: 'primaryGrip',
    supportedActions: ['Idle', 'Slash'],
    moods: ['horror', 'forest_calm', 'fantasy'],
    description: 'Crescent-bladed battle axe with ash-wood shaft, steel collar, and brass pommel.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    drawCode: `// Detailed Viking Battle Axe (origin 0,0 = primaryGrip)
// @actions: Idle, Slash
ctx.save();
ctx.rotate(-0.18);
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.5 * scale;
// Ash-wood Shaft
ctx.fillStyle = '#78350f';
ctx.beginPath();
ctx.roundRect(-8 * scale, -2.3 * scale, 38 * scale, 4.6 * scale, 1.5 * scale);
ctx.fill();
ctx.stroke();
// Brass Pommel
ctx.fillStyle = '#f5ce4e';
ctx.beginPath();
ctx.arc(-8 * scale, 0, 2.8 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
// Double Crescent Steel Head
const axeG = ctx.createLinearGradient(18 * scale, -14 * scale, 32 * scale, 14 * scale);
axeG.addColorStop(0, '#e2e8f0');
axeG.addColorStop(1, '#475569');
ctx.fillStyle = axeG;
ctx.beginPath();
ctx.moveTo(20 * scale, -4 * scale);
ctx.quadraticCurveTo(26 * scale, -14 * scale, 33 * scale, -15 * scale);
ctx.quadraticCurveTo(29 * scale, 0, 33 * scale, 15 * scale);
ctx.quadraticCurveTo(26 * scale, 14 * scale, 20 * scale, 4 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
ctx.restore();`,
  },
  {
    id: 'gear_steampunk_jetpack',
    name: 'Steampunk Jetpack',
    assetRole: 'equipment',
    category: 'Packs & Gear',
    subCategory: 'Backpacks',
    tags: ['jetpack', 'steampunk', 'fly', 'thruster', 'brass', 'pack'],
    gripType: 'back_pack',
    anchor: 'torsoWorld',
    supportedActions: ['Idle', 'Thrust'],
    moods: ['fantasy', 'forest_calm', 'horror'],
    description: 'Twin brass thruster tanks with pressure gauge and flickering exhaust plumes.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    drawCode: `// Detailed Steampunk Jetpack (origin 0,0 = torsoWorld)
// @actions: Idle, Thrust
const isThrust = action === 'thrust' || action === 'run' || action === 'walk';
const flick = Math.sin(t * 22) * 3 * scale;
ctx.save();
ctx.translate(-9 * scale, -2 * scale);
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.4 * scale;
// Twin Brass Tanks
for (const tx of [-4.5 * scale, 2.5 * scale]) {
  const tg = ctx.createLinearGradient(tx, -12 * scale, tx + 6 * scale, 8 * scale);
  tg.addColorStop(0, '#f59e0b');
  tg.addColorStop(0.5, '#b45309');
  tg.addColorStop(1, '#78350f');
  ctx.fillStyle = tg;
  ctx.beginPath();
  ctx.roundRect(tx, -11 * scale, 6.2 * scale, 20 * scale, 3 * scale);
  ctx.fill();
  ctx.stroke();
  // Thruster Nozzle
  ctx.fillStyle = '#334155';
  ctx.fillRect(tx + 1 * scale, 9 * scale, 4.2 * scale, 3.5 * scale);
  // Exhaust Flame
  if (isThrust) {
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(tx + 1 * scale, 12.5 * scale);
    ctx.lineTo(tx + 3.1 * scale, 26 * scale + flick);
    ctx.lineTo(tx + 5.2 * scale, 12.5 * scale);
    ctx.closePath();
    ctx.fill();
  }
}
// Central Pressure Gauge
ctx.fillStyle = '#e2e8f0';
ctx.beginPath();
ctx.arc(2 * scale, -2 * scale, 3.2 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
ctx.restore();`,
  },
  {
    id: 'prop_stone_pillar',
    name: 'Ancient Rune Pillar',
    assetRole: 'equipment',
    category: 'Packs & Gear',
    subCategory: 'Ground Props',
    tags: ['pillar', 'ruin', 'stone', 'rune', 'monolith', 'temple'],
    gripType: 'ground_prop',
    anchor: 'groundWorld',
    supportedActions: ['Idle', 'Glow'],
    moods: ['forest_calm', 'fantasy', 'horror'],
    description: 'Weathered mossy temple pillar etched with pulsing cyan arcane runes.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    drawCode: `// Detailed Ancient Rune Pillar (origin 0,0 = ground base)
// @actions: Idle, Glow
const boost = action === 'glow' ? 1.0 : 0.55 + 0.3 * Math.sin(t * 2.5);
ctx.save();
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.5 * scale;
// Base plinth
ctx.fillStyle = '#334155';
ctx.beginPath();
ctx.roundRect(-14 * scale, -7 * scale, 28 * scale, 7 * scale, 1.5 * scale);
ctx.fill();
ctx.stroke();
// Column shaft
const colG = ctx.createLinearGradient(-10 * scale, -64 * scale, 10 * scale, -7 * scale);
colG.addColorStop(0, '#64748b');
colG.addColorStop(1, '#334155');
ctx.fillStyle = colG;
ctx.beginPath();
ctx.roundRect(-10 * scale, -62 * scale, 20 * scale, 55 * scale, 2 * scale);
ctx.fill();
ctx.stroke();
// Capital top
ctx.fillStyle = '#475569';
ctx.beginPath();
ctx.roundRect(-13 * scale, -68 * scale, 26 * scale, 6.5 * scale, 1.5 * scale);
ctx.fill();
ctx.stroke();
// Glowing Cyan Runes
ctx.strokeStyle = \`rgba(34, 211, 238, \${boost.toFixed(2)})\`;
ctx.lineWidth = 1.8 * scale;
for (const ry of [-48, -34, -20]) {
  ctx.beginPath();
  ctx.moveTo(-4 * scale, ry * scale);
  ctx.lineTo(0, (ry - 5) * scale);
  ctx.lineTo(4 * scale, ry * scale);
  ctx.lineTo(0, (ry + 5) * scale);
  ctx.closePath();
  ctx.stroke();
}
ctx.restore();`,
  },
  {
    id: 'char_hover_drone',
    name: 'Hover Scout Drone',
    assetRole: 'character',
    category: 'Companions & Mounts',
    subCategory: 'Companions',
    tags: ['drone', 'robot', 'bot', 'sci-fi', 'cyber', 'scout'],
    gripType: 'companion',
    anchor: 'groundWorld',
    supportedActions: ['Idle', 'Scan', 'Boost'],
    moods: ['fantasy', 'horror', 'forest_calm'],
    description: 'Sleek reconnaissance drone with sweeping cyan laser scanner and pulsing hover thruster.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    drawCode: `// Detailed Hover Scout Drone (origin 0,0 = ground)
// @actions: Idle, Scan, Boost
const isScan = action === 'scan';
const isBoost = action === 'boost' || action === 'walk' || action === 'run';
const bob = Math.sin(t * (isBoost ? 7 : 3.2)) * 4.5 * scale;
ctx.save();
ctx.fillStyle = 'rgba(0,0,0,0.28)';
ctx.beginPath();
ctx.ellipse(0, 0, 14 * scale, 3.5 * scale, 0, 0, Math.PI * 2);
ctx.fill();
ctx.translate(0, -34 * scale + bob);
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.5 * scale;
// Scanner Beam
if (isScan) {
  const beamG = ctx.createLinearGradient(6 * scale, 0, 38 * scale, 26 * scale);
  beamG.addColorStop(0, 'rgba(34, 211, 238, 0.55)');
  beamG.addColorStop(1, 'rgba(34, 211, 238, 0)');
  ctx.fillStyle = beamG;
  ctx.beginPath();
  ctx.moveTo(6 * scale, 0);
  ctx.lineTo(42 * scale, 12 * scale + Math.sin(t * 4) * 6 * scale);
  ctx.lineTo(36 * scale, 30 * scale + Math.sin(t * 4) * 6 * scale);
  ctx.closePath();
  ctx.fill();
}
// Thruster Ring
ctx.fillStyle = '#38bdf8';
ctx.beginPath();
ctx.ellipse(0, 12 * scale, 7 * scale, 2.5 * scale, 0, 0, Math.PI * 2);
ctx.fill();
// Chassis Shell
const shellG = ctx.createLinearGradient(0, -12 * scale, 0, 12 * scale);
shellG.addColorStop(0, '#f8fafc');
shellG.addColorStop(1, '#475569');
ctx.fillStyle = shellG;
ctx.beginPath();
ctx.ellipse(0, 0, 14 * scale, 10 * scale, 0, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
// Optic Visor
ctx.fillStyle = '#0f172a';
ctx.beginPath();
ctx.roundRect(2 * scale, -4 * scale, 10 * scale, 6 * scale, 2 * scale);
ctx.fill();
ctx.fillStyle = '#22d3ee';
ctx.beginPath();
ctx.arc(8 * scale, -1 * scale, 2.2 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.restore();`,
  },
  {
    id: 'fx_mystic_snow',
    name: 'Mystic Snowfall',
    assetRole: 'overlay',
    category: 'Effects & Overlays',
    subCategory: 'Weather',
    tags: ['snow', 'winter', 'blizzard', 'frost', 'ice', 'overlay'],
    gripType: 'ground_prop',
    anchor: 'groundWorld',
    supportedActions: ['Static', 'Drift'],
    moods: ['forest_calm', 'fantasy', 'horror'],
    description: 'Multi-depth parallax snowflakes with soft radial bokeh halos.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    drawCode: `// Detailed Mystic Snowfall Overlay
// @actions: Static, Drift
const W = width || 540;
const H = height || 960;
const wind = action === 'drift' ? 45 : 18;
ctx.save();
for (let i = 0; i < 36; i++) {
  const depth = 0.6 + (i % 3) * 0.45;
  const sx = (((i * 73 + t * wind * depth + Math.sin(t * 1.4 + i) * 24) % W) + W) % W;
  const sy = ((i * 53 + t * (44 + (i % 4) * 16) * depth) % H);
  const r = (1.6 + (i % 3) * 1.1) * scale * depth;
  const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 2.2);
  grad.addColorStop(0, 'rgba(248, 250, 252, 0.92)');
  grad.addColorStop(0.5, 'rgba(186, 230, 253, 0.4)');
  grad.addColorStop(1, 'rgba(186, 230, 253, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(sx, sy, r * 2.2, 0, Math.PI * 2);
  ctx.fill();
}
ctx.restore();`,
  },
];

export const CHARACTER_SKINS = [
  { id: 'default', label: 'Default Chalk', primary: '#f8fafc', secondary: '#bae6fd' },
  { id: 'luminescent_minimal', label: 'Minimalist Chiaroscuro', primary: '#ffffff', secondary: '#71717a' },
  { id: 'gold_ranger', label: 'Gold Ranger', primary: '#fef08a', secondary: '#cbd5e1' },
  { id: 'cyan_neon', label: 'Cyan Runner', primary: '#67e8f9', secondary: '#e2e8f0' },
  { id: 'crimson_hunter', label: 'Crimson Hunter', primary: '#fda4af', secondary: '#f1f5f9' },
  { id: 'emerald_spirit', label: 'Emerald Spirit', primary: '#6ee7b7', secondary: '#ddd6fe' },
];

export function getSkinPreset(skinId) {
  return CHARACTER_SKINS.find((s) => s.id === skinId) || CHARACTER_SKINS[0];
}

const compiledCodeCache = new Map();

const FORGE_SCOPE_PARAMS = new Set([
  'ctx',
  'env',
  'anchors',
  'state',
  'scale',
  't',
  'width',
  'height',
  'groundY',
  'camX',
  'x',
  'y',
  'action',
  'recoilPulse',
  'spring',
  'tween',
  'noise1D',
  'glowCtx',
  'drawRimLight',
]);

/**
 * Strip accidental `const scale = ...` / `let t = ...` statements emitted by LLMs
 * for variables already injected as `new Function(...)` parameters, preventing
 * `SyntaxError: Identifier '...' has already been declared`.
 */
export function stripRedeclaredScopeParams(codeBody) {
  const src = String(codeBody || '');
  if (!src) return src;
  return src
    .split(/\r?\n/)
    .map((line) => {
      const m = line.match(
        /^(\s*)(?:const|let|var)\s+([a-zA-Z_$][\w$]*)\s*=\s*([^;\r\n]+?);?\s*(\/\/.*)?$/
      );
      if (!m) return line;
      const [, indent, ident, rhs, comment] = m;
      if (!FORGE_SCOPE_PARAMS.has(ident)) return line;
      const trimmedRhs = rhs.trim();
      const isIdentity =
        trimmedRhs === ident ||
        new RegExp(`^${ident}\\s*\\|\\|\\s*.+$`).test(trimmedRhs) ||
        new RegExp(`^Number\\(${ident}`).test(trimmedRhs) ||
        new RegExp(`^String\\(${ident}`).test(trimmedRhs);
      // Drop redundant `const scale = scale || 1;` / `const width = canvas.width;` style lines cleanly
      if (isIdentity || /\b(canvas|window|ctx\.canvas)\b/.test(trimmedRhs) || /^[0-9.]+$/.test(trimmedRhs)) {
        return `${indent}// stripped redeclaration of '${ident}'${comment ? ` ${comment}` : ''}`;
      }
      // If RHS computes a genuinely different expression (e.g. `const scale = 2.0`), convert to safe assignment or keep readable
      return `${indent}${ident} = ${trimmedRhs};${comment ? ` ${comment}` : ''}`;
    })
    .join('\n');
}

/**
 * Pre-compile auto-sanitizer for pasted or AI-generated Canvas 2D draw scripts.
 * Strips markdown fences & prose, normalizes smart quotes, lowercases action checks,
 * normalizes `module.exports`, and balances truncated `{}` / `()` brackets cleanly.
 */
export function sanitizeCustomDrawCode(rawCode) {
  const original = String(rawCode || '').trim();
  if (!original) return { code: '', sanitized: false, notes: [] };
  let code = original;
  const notes = [];

  // 1. Extract code block if markdown fences exist anywhere in text
  const fencedBlock = code.match(/```(?:javascript|js|ts|jsx|tsx|html)?\s*([\s\S]*?)```/i);
  if (fencedBlock && fencedBlock[1].trim()) {
    code = fencedBlock[1].trim();
    notes.push('stripped markdown fences');
  } else {
    const strippedFences = code
      .replace(/^```(?:javascript|js|ts|jsx|tsx|html)?\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();
    if (strippedFences !== code) {
      code = strippedFences;
      notes.push('stripped markdown fences');
    }
  }

  // 2. Strip stray leading AI explanation prose (lines before first code token)
  const lines = code.split(/\r?\n/);
  const codeLineStartRe = /^\s*(?:\/\/|\/\*|\*\/|\*|export\b|module\.exports\b|function\b|const\b|let\b|var\b|if\b|for\b|while\b|switch\b|try\b|ctx\b|helpers\b|state\b|\{|\(|return\b|[a-zA-Z_$][\w$]*\s*[=.(\[])/;
  let firstCodeIdx = 0;
  while (firstCodeIdx < lines.length && lines[firstCodeIdx].trim() && !codeLineStartRe.test(lines[firstCodeIdx])) {
    firstCodeIdx++;
  }
  if (firstCodeIdx > 0 && firstCodeIdx < lines.length) {
    code = lines.slice(firstCodeIdx).join('\n').trim();
    notes.push('removed leading prose');
  }

  // 3. Normalize smart curly quotes & unicode dashes
  const normalizedQuotes = code
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\u2212/g, '-');
  if (normalizedQuotes !== code) {
    code = normalizedQuotes;
    notes.push('normalized smart quotes');
  }

  // 4. Normalize CommonJS `module.exports = ...` -> `export default ...`
  if (/\bmodule\.exports\s*=/.test(code)) {
    code = code.replace(/\bmodule\.exports\s*=\s*/g, 'export default ');
    notes.push('converted module.exports');
  }

  // 5. Ensure newline/semicolon separation before top-level `export default` or `function draw`
  const fixedBreaks = code.replace(/([^\s;{])\s+(?=(?:export\s+default|function\s+draw)\b)/g, '$1;\n');
  if (fixedBreaks !== code) {
    code = fixedBreaks;
    notes.push('inserted missing separator before export/draw');
  }

  // 6. Lexer-aware bracket balancing for truncated `{}` / `()`
  const stack = [];
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    const next = code[i + 1];
    if (inLineComment) {
      if (ch === '\n' || ch === '\r') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inSingle) {
      if (ch === '\\') { i++; continue; }
      if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '\\') { i++; continue; }
      if (ch === '"') inDouble = false;
      continue;
    }
    if (inTemplate) {
      if (ch === '\\') { i++; continue; }
      if (ch === '`') inTemplate = false;
      continue;
    }
    if (ch === '/' && next === '/') { inLineComment = true; i++; continue; }
    if (ch === '/' && next === '*') { inBlockComment = true; i++; continue; }
    if (ch === "'") { inSingle = true; continue; }
    if (ch === '"') { inDouble = true; continue; }
    if (ch === '`') { inTemplate = true; continue; }
    if (ch === '(') stack.push(')');
    else if (ch === '{') stack.push('}');
    else if (ch === '[' ) stack.push(']');
    else if ((ch === ')' || ch === '}' || ch === ']') && stack.length > 0 && stack[stack.length - 1] === ch) {
      stack.pop();
    }
  }
  if (stack.length > 0 && stack.length <= 4) {
    code = `${code}\n${stack.reverse().join('')}`;
    notes.push('auto-closed unclosed brackets');
  }

  return {
    code,
    sanitized: code !== original,
    notes,
  };
}

function findSyntaxErrorLine(sourceCode) {
  const src = String(sourceCode || '');
  if (!src) return null;
  const lines = src.split(/\r?\n/);

  // 1. Incremental prefix parse to pinpoint the exact earliest line producing a non-EOF syntax error
  for (let idx = 0; idx < lines.length; idx++) {
    const prefix = lines.slice(0, idx + 1).join('\n');
    try {
      // eslint-disable-next-line no-new-func
      new Function(prefix);
    } catch (e) {
      const m = String(e?.message || '');
      if (!/Unexpected end of input|Unterminated/i.test(m)) {
        return idx + 1;
      }
    }
  }

  // 2. Bracket mismatch fallback (points to first unclosed opener or unexpected closer)
  const openStack = [];
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    let inS = false;
    let inD = false;
    for (let j = 0; j < line.length; j++) {
      const ch = line[j];
      if (!inS && !inD && ch === '/' && line[j + 1] === '/') break;
      if (!inD && ch === "'" && line[j - 1] !== '\\') { inS = !inS; continue; }
      if (!inS && ch === '"' && line[j - 1] !== '\\') { inD = !inD; continue; }
      if (inS || inD) continue;
      if (ch === '(' || ch === '{' || ch === '[') {
        openStack.push({ ch, line: lineIdx + 1 });
      } else if (ch === ')' || ch === '}' || ch === ']') {
        const expected = ch === ')' ? '(' : ch === '}' ? '{' : '[';
        const top = openStack[openStack.length - 1];
        if (!top || top.ch !== expected) return lineIdx + 1;
        openStack.pop();
      }
    }
  }
  if (openStack.length > 0) return openStack[openStack.length - 1].line;
  return lines.length || 1;
}

function formatCompileErrorWithLine(err, wrapperOffset = 0, sourceCode = '') {
  const msg = err instanceof Error ? err.message : 'Syntax error in canvas code.';
  const stack = err instanceof Error ? String(err.stack || '') : '';
  // Look for `<anonymous>:LINE:COL` or `Function:LINE:COL`
  const lineMatch = stack.match(/(?:<anonymous>|Function):(\d+)(?::(\d+))?/);
  if (lineMatch) {
    // V8 adds 2 wrapper lines for `new Function(...)` header (`function anonymous(...) {\n`)
    const rawLine = Math.max(1, Number(lineMatch[1]) - 2 - wrapperOffset);
    return {
      line: rawLine,
      error: `Line ${rawLine}: ${msg}`,
    };
  }
  const inferredLine = findSyntaxErrorLine(sourceCode);
  if (inferredLine) {
    return {
      line: inferredLine,
      error: `Line ${inferredLine}: ${msg}`,
    };
  }
  return { line: null, error: msg };
}

export function compileCustomDrawCode(rawCode) {
  const { code } = sanitizeCustomDrawCode(rawCode);
  if (!code) {
    return { fn: null, error: 'Code editor is empty.', line: null };
  }
  if (compiledCodeCache.has(code)) {
    return compiledCodeCache.get(code);
  }

  let wrapperOffset = 0;
  try {
    // Case 1: Module-style or explicit `draw(ctx, state, t, helpers)` / `export default { actions, states, draw }`
    const withoutLeadComments = code.replace(/^(?:\s*(?:\/\/[^\r\n]*|\/\*[\s\S]*?\*\/)\s*)*/, '');
    const isExplicitDrawFn =
      /\bexport\s+default\b/.test(withoutLeadComments) ||
      /(?:^|\n)\s*(?:export\s+)?function\s+draw\s*\(/m.test(withoutLeadComments) ||
      /(?:^|\n)\s*(?:export\s+)?(?:const|let|var)\s+draw\s*=/m.test(withoutLeadComments);

    if (isExplicitDrawFn) {
      const sanitizedModuleSrc = withoutLeadComments
        .replace(/^\s*export\s+default\s+/m, 'const __defaultExport = ')
        .replace(/\bexport\s+(?=(?:function|const|let|var|class)\b)/g, '');
      wrapperOffset = 2; // `"use strict";\n` lines above module src
      const moduleBootstrap = `
"use strict";
${sanitizedModuleSrc}
const __exp = typeof __defaultExport !== "undefined" ? __defaultExport : null;
const __fn = typeof __exp === "function"
  ? __exp
  : (__exp && typeof __exp.draw === "function")
    ? __exp.draw
    : (typeof draw === "function" ? draw : null);
const __acts = Array.isArray(__exp?.actions)
  ? __exp.actions
  : Array.isArray(__exp?.states)
    ? __exp.states
    : (typeof actions !== "undefined" && Array.isArray(actions))
      ? actions
      : (typeof states !== "undefined" && Array.isArray(states))
        ? states
        : null;
return { drawFn: __fn, exportedActions: __acts };
`;
      // eslint-disable-next-line no-new-func
      const modFactory = new Function(moduleBootstrap);
      const modResult = modFactory();
      if (modResult && typeof modResult.drawFn === 'function') {
        const result = {
          fn: (ctx, env) => {
            const safeEnv = env || {};
            const baseState = safeEnv.state && typeof safeEnv.state === 'object' ? safeEnv.state : {};
            const tVal = Number.isFinite(Number(safeEnv.t)) ? Number(safeEnv.t) : 0;
            const scaleVal =
              Number.isFinite(Number(safeEnv.scale)) && Number(safeEnv.scale) > 0
                ? Number(safeEnv.scale)
                : Number(baseState.scale) || 1;
            const progressVal =
              Number.isFinite(Number(baseState.progress))
                ? Number(baseState.progress)
                : (tVal * 0.45) % 1;
            const actVal = String(safeEnv.action || baseState.action || 'idle').toLowerCase();
            const mergedState = {
              ...baseState,
              action: actVal,
              state: actVal,
              stateName: actVal,
              animAction: actVal,
              pose: actVal,
              scale: scaleVal,
              t: tVal,
              progress: progressVal,
            };
            const baseHelpers = safeEnv.helpers && typeof safeEnv.helpers === 'object' ? safeEnv.helpers : {};
            const helpersObj = {
              scale: scaleVal,
              t: tVal,
              progress: progressVal,
              width: safeEnv.width,
              height: safeEnv.height,
              groundY: safeEnv.groundY,
              camX: safeEnv.camX,
              x: safeEnv.x,
              y: safeEnv.y,
              action: actVal,
              recoilPulse: safeEnv.recoilPulse || 0,
              anchors: safeEnv.anchors,
              palette: safeEnv.palette,
              spring: safeEnv.spring,
              tween: safeEnv.tween,
              noise1D: safeEnv.noise1D,
              glowCtx: safeEnv.glowCtx || null,
              drawRimLight: safeEnv.drawRimLight,
              ...baseHelpers,
            };
            return modResult.drawFn(ctx, mergedState, tVal, helpersObj);
          },
          error: '',
          line: null,
        };
        compiledCodeCache.set(code, result);
        return result;
      }
    }

    // Case 2: Single function wrapper OR raw Studio canvas body statements
    wrapperOffset = 0;
    const singleFnWrapper = withoutLeadComments.match(
      /^(?:export\s+(?:default\s+)?)?(?:function(?:\s+[a-zA-Z_$][\w$]*)?\s*\([^)]*\)|(?:const|let|var)\s+[a-zA-Z_$][\w$]*\s*=\s*(?:function\s*)?\([^)]*\)\s*=>|\([^)]*\)\s*=>)\s*\{([\s\S]*)\};?\s*$/
    );
    let body = singleFnWrapper ? singleFnWrapper[1] : code;
    body = stripRedeclaredScopeParams(body);
    const makeRunner = (src) =>
      // eslint-disable-next-line no-new-func
      new Function(
        'ctx',
        'env',
        'anchors',
        'state',
        'scale',
        't',
        'width',
        'height',
        'groundY',
        'camX',
        'x',
        'y',
        'action',
        'recoilPulse',
        'spring',
        'tween',
        'noise1D',
        'glowCtx',
        'drawRimLight',
        'helpers',
        src
      );
    let runner;
    try {
      runner = makeRunner(body);
    } catch (syntaxErr) {
      // Rescue LLM outputs that leave 1-2 stray trailing '}' characters
      let trimmedBody = body.trim();
      let rescued = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        if (!trimmedBody.endsWith('}')) break;
        trimmedBody = trimmedBody.slice(0, -1).trim();
        try {
          rescued = makeRunner(trimmedBody);
          break;
        } catch {
          // continue trimming
        }
      }
      if (!rescued) throw syntaxErr;
      runner = rescued;
    }
    const result = {
      fn: (ctx, env) => {
        const tVal = Number.isFinite(Number(env.t)) ? Number(env.t) : 0;
        const progressVal =
          Number.isFinite(Number(env.state?.progress))
            ? Number(env.state.progress)
            : (tVal * 0.45) % 1;
        const actVal = String(env.action || env.state?.action || 'idle').toLowerCase();
        const mergedState = {
          ...(env.state && typeof env.state === 'object' ? env.state : {}),
          action: actVal,
          state: actVal,
          stateName: actVal,
          animAction: actVal,
          pose: actVal,
          scale: env.scale,
          t: tVal,
          progress: progressVal,
        };
        const helpersObj =
          env.helpers && typeof env.helpers === 'object'
            ? env.helpers
            : {
                scale: env.scale,
                t: tVal,
                progress: progressVal,
                width: env.width,
                height: env.height,
                groundY: env.groundY,
                camX: env.camX,
                x: env.x,
                y: env.y,
                action: actVal,
                recoilPulse: env.recoilPulse || 0,
                anchors: env.anchors,
                palette: env.palette,
                spring: env.spring,
                tween: env.tween,
                noise1D: env.noise1D,
                glowCtx: env.glowCtx || null,
                drawRimLight: env.drawRimLight,
              };
        return runner(
          ctx,
          env,
          env.anchors,
          mergedState,
          env.scale,
          tVal,
          env.width,
          env.height,
          env.groundY,
          env.camX,
          env.x,
          env.y,
          actVal,
          env.recoilPulse || 0,
          env.spring,
          env.tween,
          env.noise1D,
          env.glowCtx || null,
          env.drawRimLight,
          helpersObj
        );
      },
      error: '',
      line: null,
    };
    compiledCodeCache.set(code, result);
    return result;
  } catch (err) {
    const formatted = formatCompileErrorWithLine(err, wrapperOffset, code);
    return {
      fn: null,
      error: formatted.error,
      line: formatted.line,
    };
  }
}

/**
 * Extracts supported action names declared in custom <canvas> drawCode
 * via `// @actions: Idle, Walk, Peck` or `action === 'peck'` / `case 'flap':`.
 */
export function extractActionsFromDrawCode(rawCode) {
  const code = String(rawCode || '');
  const found = new Set();
  const IGNORED_ACTION_TOKENS = new Set([
    'none',
    'string',
    'number',
    'boolean',
    'undefined',
    'object',
    'function',
    'symbol',
  ]);

  // Strip /* ... */ block comments before scanning for // @actions: or // @states: or exported actions/states arrays
  const withoutBlockComments = code.replace(/\/\*[\s\S]*?\*\//g, '');

  // Check exported/module `actions: ['...']` or `states: ['...']` or `const actions = [...]`
  const arrayDeclRe = /\b(?:export\s+(?:const|let|var)\s+|(?:const|let|var)\s+)?(?:actions|states)\s*[:=]\s*\[([^\]]+)\]/g;
  let arrMatch;
  while ((arrMatch = arrayDeclRe.exec(withoutBlockComments)) !== null) {
    const itemRe = /['"]([a-zA-Z0-9_\s-]{2,28})['"]/g;
    let it;
    while ((it = itemRe.exec(arrMatch[1])) !== null) {
      const clean = it[1].trim();
      if (clean && !IGNORED_ACTION_TOKENS.has(clean.toLowerCase())) {
        found.add(clean.charAt(0).toUpperCase() + clean.slice(1));
      }
    }
  }
  if (found.size > 0) {
    return Array.from(found);
  }

  const tagMatch = withoutBlockComments.match(/^\s*\/\/\s*@(?:actions?|states?)\s*:\s*([^\r\n]+)/im);
  if (tagMatch) {
    const rawTag = tagMatch[1].trim();
    if (/^(none|static\s*only|no\s*actions?)$/i.test(rawTag)) {
      return [];
    }
    for (const part of rawTag.split(/[|,;/]+/)) {
      const clean = part.trim();
      if (clean && !IGNORED_ACTION_TOKENS.has(clean.toLowerCase())) {
        found.add(clean.charAt(0).toUpperCase() + clean.slice(1));
      }
    }
  }

  const eqRe = /\b(?:action|act|stateName|state\.action|state\.state|helpers\.action)\s*===?\s*['"]([a-zA-Z0-9_-]{2,28})['"]/g;
  let m;
  while ((m = eqRe.exec(withoutBlockComments)) !== null) {
    const prefix = withoutBlockComments.slice(Math.max(0, m.index - 10), m.index);
    if (/\btypeof\s+$/.test(prefix)) continue;
    const id = m[1].trim();
    if (id && !IGNORED_ACTION_TOKENS.has(id.toLowerCase())) {
      found.add(id.charAt(0).toUpperCase() + id.slice(1));
    }
  }

  const includesRe = /\b(?:action|act|stateName)\s*\.includes\(\s*['"]([a-zA-Z0-9_-]{2,28})['"]\s*\)/g;
  while ((m = includesRe.exec(withoutBlockComments)) !== null) {
    const id = m[1].trim();
    if (id && !IGNORED_ACTION_TOKENS.has(id.toLowerCase())) {
      found.add(id.charAt(0).toUpperCase() + id.slice(1));
    }
  }

  const caseRe = /\bcase\s+['"]([a-zA-Z0-9_-]{2,24})['"]\s*:/g;
  while ((m = caseRe.exec(withoutBlockComments)) !== null) {
    const id = m[1].trim();
    if (id && !IGNORED_ACTION_TOKENS.has(id.toLowerCase())) {
      found.add(id.charAt(0).toUpperCase() + id.slice(1));
    }
  }

  return Array.from(found);
}

/**
 * Inspects an asset's actual drawing code and metadata to build a verified capability profile.
 */
export function inspectAssetCapabilities(asset, starredSet = null) {
  if (!asset) return null;
  const code = String(asset.drawCode || '').trim();
  const isCustom = Boolean(asset.isCustom || code.length > 0);
  const ragSet = starredSet instanceof Set ? starredSet : new Set(getRagReferenceAssetIds());
  const codeActions = code ? extractActionsFromDrawCode(code) : [];
  const declaredActions = Array.isArray(asset.supportedActions)
    ? asset.supportedActions.map((a) => String(a || '').trim()).filter(Boolean)
    : [];
  const verifiedActions = Array.from(
    new Set([...(codeActions.length > 0 ? codeActions : []), ...declaredActions])
  );
  if (verifiedActions.length === 0) verifiedActions.push('Idle');

  const compiled = code ? compileCustomDrawCode(code) : { fn: null, error: '' };
  const runtimeCompatible = !code || (Boolean(compiled.fn) && !compiled.error);

  const techniques = [];
  if (/createLinearGradient|createRadialGradient/.test(code)) techniques.push('gradients');
  if (/bezierCurveTo|quadraticCurveTo/.test(code)) techniques.push('curves');
  if (/\b(yawDeg|yawRad|cosYaw|sinYaw)\b/.test(code)) techniques.push('2.5d_yaw');
  if (/\b(glowCtx|drawRimLight)\b/.test(code)) techniques.push('rim_glow');
  if (/\bactionProgress\b/.test(code)) techniques.push('action_progress');

  const hay = `${asset.name || ''} ${(asset.tags || []).join(' ')} ${verifiedActions.join(' ')}`.toLowerCase();
  const availableInteractions = [];
  if (asset.gripType === 'mount' || asset.category === 'Mounts' || /\b(ride|gallop|mount|saddle)\b/.test(hay)) {
    availableInteractions.push('mount', 'ride', 'dismount');
  }
  if (/\b(shoot|fire|aim|quickdraw|gun|revolver|bow|attack|strike|punch|kick)\b/.test(hay)) {
    availableInteractions.push('attack', 'shoot', 'disarm');
  }
  if (/\b(carry|rescue|hold|lift|talk|beg)\b/.test(hay)) {
    availableInteractions.push('rescue', 'talk');
  }

  return {
    id: asset.id,
    name: asset.name || asset.id,
    identity: String(asset.name || asset.id).toLowerCase(),
    category: asset.category || 'General',
    subCategory: asset.subCategory || 'General',
    role: asset.assetRole || 'equipment',
    gripType: asset.gripType || '',
    anchor: asset.anchor || 'groundWorld',
    style: techniques.length >= 2 ? 'layered_25d' : isCustom ? 'custom_canvas' : 'procedural_rig',
    techniques,
    declaredActions,
    codeExtractedActions: codeActions,
    supportedActions: verifiedActions,
    availableInteractions: Array.from(new Set(availableInteractions)),
    drawCodeLength: code.length,
    runtimeCompatible,
    compileError: compiled.error || '',
    starred: ragSet.has(asset.id),
    validationStatus: !runtimeCompatible ? 'INCOMPATIBLE' : isCustom ? 'VALIDATED' : 'BUILTIN',
  };
}

function readStoredFolders() {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(FOLDERS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean = {};
    for (const [cat, subs] of Object.entries(parsed)) {
      const c = String(cat || '').trim();
      if (!c) continue;
      clean[c] = Array.isArray(subs)
        ? Array.from(new Set(subs.map((s) => String(s || '').trim()).filter(Boolean)))
        : [];
    }
    return clean;
  } catch {
    return {};
  }
}

function writeStoredFolders(folderMap) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(folderMap));
}

export function getRagReferenceAssetIds() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RAG_REF_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function toggleRagReferenceAsset(assetId) {
  const id = String(assetId || '').trim();
  if (!id) return getRagReferenceAssetIds();
  const current = new Set(getRagReferenceAssetIds());
  if (current.has(id)) current.delete(id);
  else current.add(id);
  const next = Array.from(current);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(RAG_REF_STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}

export function getStoryPacks() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORY_PACKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed
          .filter((p) => p && typeof p === 'object' && p.id && p.name)
          .map((p) => ({
            id: String(p.id),
            name: String(p.name),
            theme: String(p.theme || 'general'),
            assetIds: Array.isArray(p.assetIds) ? Array.from(new Set(p.assetIds.map(String).filter(Boolean))) : [],
            strictMode: p.strictMode !== false,
            autoGenerated: Boolean(p.autoGenerated),
            createdAt: Number(p.createdAt) || Date.now(),
          }))
      : [];
  } catch {
    return [];
  }
}

function writeStoryPacks(packs) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORY_PACKS_STORAGE_KEY, JSON.stringify(packs));
  } catch {
    // ignore storage quota
  }
}

export function saveStoryPack(packInput) {
  const name = String(packInput?.name || '').trim() || 'Untitled Pack';
  const id =
    String(packInput?.id || '').trim() ||
    `pack_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32)}_${Date.now().toString(36)}`;
  const assetIds = Array.isArray(packInput?.assetIds)
    ? Array.from(new Set(packInput.assetIds.map(String).filter(Boolean)))
    : [];
  const nextPack = {
    id,
    name,
    theme: String(packInput?.theme || 'general'),
    assetIds,
    strictMode: packInput?.strictMode !== false,
    autoGenerated: Boolean(packInput?.autoGenerated),
    createdAt: Number(packInput?.createdAt) || Date.now(),
  };
  const current = getStoryPacks();
  const idx = current.findIndex((p) => p.id === id);
  const updated = idx >= 0 ? current.map((p, i) => (i === idx ? nextPack : p)) : [nextPack, ...current];
  writeStoryPacks(updated);
  return nextPack;
}

export function deleteStoryPack(packId) {
  const id = String(packId || '').trim();
  const updated = getStoryPacks().filter((p) => p.id !== id);
  writeStoryPacks(updated);
  return updated;
}

export function addAssetToStoryPack(packId, assetId) {
  const pId = String(packId || '').trim();
  const aId = String(assetId || '').trim();
  if (!pId || !aId) return getStoryPacks();
  const current = getStoryPacks();
  const target = current.find((p) => p.id === pId);
  if (!target) return current;
  if (!target.assetIds.includes(aId)) {
    saveStoryPack({ ...target, assetIds: [...target.assetIds, aId] });
  }
  return getStoryPacks();
}

export function removeAssetFromStoryPack(packId, assetId) {
  const pId = String(packId || '').trim();
  const aId = String(assetId || '').trim();
  if (!pId || !aId) return getStoryPacks();
  const current = getStoryPacks();
  const target = current.find((p) => p.id === pId);
  if (!target) return current;
  saveStoryPack({ ...target, assetIds: target.assetIds.filter((x) => x !== aId) });
  return getStoryPacks();
}

export function getCatalogForPack(packId, fullCatalog = null) {
  const catalog = Array.isArray(fullCatalog) ? fullCatalog : getAssetCatalog();
  const pack = getStoryPacks().find((p) => p.id === packId);
  if (!pack) return catalog;
  const idSet = new Set(pack.assetIds || []);
  return catalog.filter((a) => idSet.has(a.id));
}

export function autoCreateOrUpdateStoryPack({ title, theme = 'general', assetIds = [] }) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) return null;
  const current = getStoryPacks();
  const existing = current.find(
    (p) => p.name.toLowerCase() === cleanTitle.toLowerCase()
  );
  const mergedIds = Array.from(
    new Set([...(existing?.assetIds || []), ...(Array.isArray(assetIds) ? assetIds.map(String).filter(Boolean) : [])])
  );
  return saveStoryPack({
    id: existing?.id,
    name: cleanTitle,
    theme: theme || existing?.theme || 'general',
    assetIds: mergedIds,
    strictMode: existing?.strictMode ?? true,
    autoGenerated: true,
    createdAt: existing?.createdAt,
  });
}

export function getFolderStructure(catalog = null) {
  const items = Array.isArray(catalog) ? catalog : getAssetCatalog();
  const customMap = readStoredFolders();
  const subCategoriesByCategory = {};
  const categorySet = new Set(ASSET_CATEGORIES);

  for (const cat of ASSET_CATEGORIES) {
    subCategoriesByCategory[cat] = new Set();
  }

  for (const [rawCat, subs] of Object.entries(customMap)) {
    const cat = normalizeCategoryName(rawCat);
    if (!cat) continue;
    categorySet.add(cat);
    if (!subCategoriesByCategory[cat]) subCategoriesByCategory[cat] = new Set();
    for (const sub of subs) {
      const cleanSub = normalizeSubCategoryName(sub, rawCat, cat, '');
      if (cleanSub) subCategoriesByCategory[cat].add(cleanSub);
    }
  }

  for (const item of items) {
    const cat = String(item.category || '').trim() || 'Weapons';
    const sub = String(item.subCategory || '').trim();
    categorySet.add(cat);
    if (!subCategoriesByCategory[cat]) subCategoriesByCategory[cat] = new Set();
    if (sub) subCategoriesByCategory[cat].add(sub);
  }

  const outSubs = {};
  for (const [cat, set] of Object.entries(subCategoriesByCategory)) {
    if (set.size > 0) {
      outSubs[cat] = Array.from(set);
    }
  }

  return {
    categories: Array.from(categorySet),
    customCategories: Object.keys(customMap).filter((c) => !ASSET_CATEGORIES.includes(c)),
    subCategoriesByCategory: outSubs,
  };
}

export function createCustomFolder(categoryName, subCategoryName = '') {
  const cat = String(categoryName || '').trim();
  if (!cat) {
    throw new Error('Category folder name is required.');
  }
  const sub = String(subCategoryName || '').trim();
  const map = readStoredFolders();
  const existingSubs = new Set(map[cat] || []);
  if (sub) existingSubs.add(sub);
  map[cat] = Array.from(existingSubs);
  writeStoredFolders(map);
  return getFolderStructure();
}

export function deleteCustomFolder(categoryName, subCategoryName = '') {
  const cat = String(categoryName || '').trim();
  if (!cat) return getFolderStructure();
  const sub = String(subCategoryName || '').trim();
  const map = readStoredFolders();

  if (sub) {
    if (map[cat]) {
      map[cat] = map[cat].filter((s) => s !== sub);
      if (map[cat].length === 0 && ASSET_CATEGORIES.includes(cat)) {
        delete map[cat];
      }
    }
  } else {
    delete map[cat];
  }
  writeStoredFolders(map);
  return getFolderStructure();
}

function readStoredCustomAssets() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string');
  } catch {
    return [];
  }
}

function writeStoredCustomAssets(customAssets) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(customAssets));
}

function readDeletedBuiltinIds() {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(DELETED_BUILTIN_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

function writeDeletedBuiltinIds(idSet) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(DELETED_BUILTIN_KEY, JSON.stringify(Array.from(idSet)));
}

function inferAssetCreatedAt(asset) {
  if (typeof asset?.createdAt === 'number' && Number.isFinite(asset.createdAt)) {
    return asset.createdAt;
  }
  const id = String(asset?.id || '');
  const lastPart = id.split('_').pop() || '';
  const parsed = parseInt(lastPart, 36);
  if (Number.isFinite(parsed) && parsed > 1_600_000_000_000) {
    return parsed;
  }
  return asset?.isCustom ? 1 : 0;
}

const BUILTIN_PLACEMENT_OVERRIDES = {
  horse: { category: 'Mounts', subCategory: 'Mounts', assetRole: 'equipment' },
  dog_companion: { category: 'Companions', subCategory: 'Companions', assetRole: 'equipment' },
  char_hover_drone: { category: 'Companions', subCategory: 'Drones', assetRole: 'character' },
  char_forest_wolf: { category: 'Animals', subCategory: 'Wild Animals', assetRole: 'character' },
  char_clockwork_owl: { category: 'Animals', subCategory: 'Birds & Owls', assetRole: 'character' },
  prop_wooden_boat: { category: 'Vehicles', subCategory: 'Boats', assetRole: 'equipment' },
  forest_ranger: { category: 'Characters', subCategory: 'Heroes', assetRole: 'character' },
  char_armored_knight: { category: 'Characters', subCategory: 'Knights', assetRole: 'character' },
  shadow_beast: { category: 'NPCs', subCategory: 'Monsters', assetRole: 'character' },
  spectral_ghost: { category: 'NPCs', subCategory: 'Spirits', assetRole: 'character' },
  char_crystal_golem: { category: 'NPCs', subCategory: 'Golems', assetRole: 'character' },
  field_shotgun: { category: 'Weapons', subCategory: 'Firearms', assetRole: 'equipment' },
  longbow: { category: 'Weapons', subCategory: 'Bows', assetRole: 'equipment' },
  weapon_crystal_staff: { category: 'Weapons', subCategory: 'Staves', assetRole: 'equipment' },
  weapon_runic_sword: { category: 'Weapons', subCategory: 'Melee Blades', assetRole: 'equipment' },
  weapon_battle_axe: { category: 'Weapons', subCategory: 'Melee Blades', assetRole: 'equipment' },
  ranger_hat: { category: 'Costumes', subCategory: 'Headwear', assetRole: 'equipment' },
  explorer_scarf: { category: 'Costumes', subCategory: 'Outerwear', assetRole: 'equipment' },
  backpack: { category: 'Packs & Gear', subCategory: 'Backpacks', assetRole: 'equipment' },
  gear_steampunk_jetpack: { category: 'Packs & Gear', subCategory: 'Jetpacks', assetRole: 'equipment' },
  lantern: { category: 'Lighting', subCategory: 'Hand Lamps', assetRole: 'equipment' },
  prop_campfire: { category: 'Lighting', subCategory: 'Fires', assetRole: 'equipment' },
  dropped_gear: { category: 'Props', subCategory: 'Ground Props', assetRole: 'equipment' },
  prop_wooden_ladder: { category: 'Tools', subCategory: 'Utility Tools', assetRole: 'equipment' },
  prop_treasure_chest: { category: 'Props', subCategory: 'Containers & Relics', assetRole: 'equipment' },
  prop_stone_pillar: { category: 'Props', subCategory: 'World Props', assetRole: 'equipment' },
  prop_ancient_door: { category: 'Props', subCategory: 'Structures & Doors', assetRole: 'equipment' },
  bg_forest: { category: 'Backgrounds', subCategory: 'Forests', assetRole: 'background' },
  bg_arena: { category: 'Backgrounds', subCategory: 'Arenas', assetRole: 'background' },
  bg_cyber: { category: 'Backgrounds', subCategory: 'Sci-Fi', assetRole: 'background' },
  bg_cosmic: { category: 'Backgrounds', subCategory: 'Space', assetRole: 'background' },
  fx_fireflies: { category: 'Effects', subCategory: 'Atmosphere', assetRole: 'overlay' },
  fx_rain: { category: 'Effects', subCategory: 'Weather', assetRole: 'overlay' },
  fx_mystic_snow: { category: 'Effects', subCategory: 'Weather', assetRole: 'overlay' },
};

const CATEGORY_ALIAS_MAP = new Map([
  ['characters', 'Characters'],
  ['heroes', 'Characters'],
  ['anatomy & biology', 'Characters'],
  ['anatomy', 'Characters'],
  ['biology', 'Characters'],
  ['humans', 'Characters'],
  ['people', 'Characters'],

  ['npcs', 'NPCs'],
  ['characters & npcs', 'NPCs'],
  ['villains', 'NPCs'],
  ['monsters', 'NPCs'],
  ['creatures', 'NPCs'],
  ['spirits', 'NPCs'],
  ['actors', 'NPCs'],

  ['animals', 'Animals'],
  ['pets', 'Animals'],
  ['wildlife', 'Animals'],
  ['birds', 'Animals'],

  ['companions', 'Companions'],
  ['companions & mounts', 'Companions'],
  ['drones', 'Companions'],

  ['mounts', 'Mounts'],

  ['vehicles', 'Vehicles'],
  ['2 wheelers', 'Vehicles'],
  ['two wheelers', 'Vehicles'],
  ['bikes', 'Vehicles'],
  ['motorcycles', 'Vehicles'],
  ['transport', 'Vehicles'],
  ['cars', 'Vehicles'],
  ['boats', 'Vehicles'],

  ['weapons', 'Weapons'],
  ['weapons & tools', 'Weapons'],
  ['melee', 'Weapons'],
  ['ranged', 'Weapons'],
  ['firearms', 'Weapons'],
  ['guns', 'Weapons'],
  ['swords', 'Weapons'],
  ['blades', 'Weapons'],
  ['magic', 'Weapons'],
  ['wands', 'Weapons'],

  ['tools', 'Tools'],
  ['gadgets', 'Tools'],

  ['lighting', 'Lighting'],
  ['hand lamps', 'Lighting'],
  ['fires', 'Lighting'],

  ['props', 'Props'],
  ['lighting & props', 'Props'],
  ['ground props', 'Props'],
  ['world props', 'Props'],
  ['containers', 'Props'],
  ['structures', 'Props'],
  ['doors', 'Props'],
  ['furniture', 'Props'],

  ['packs & gear', 'Packs & Gear'],
  ['packs', 'Packs & Gear'],
  ['gear', 'Packs & Gear'],
  ['backpacks', 'Packs & Gear'],
  ['bags', 'Packs & Gear'],
  ['accessories', 'Packs & Gear'],

  ['costumes', 'Costumes'],
  ['clothing', 'Costumes'],
  ['armor', 'Costumes'],
  ['headwear', 'Costumes'],
  ['hats', 'Costumes'],
  ['scarves', 'Costumes'],
  ['outfits', 'Costumes'],
  ['apparel', 'Costumes'],

  ['backgrounds', 'Backgrounds'],
  ['backgrounds & worlds', 'Backgrounds'],
  ['scenes', 'Backgrounds'],
  ['scenery', 'Backgrounds'],
  ['landscapes', 'Backgrounds'],

  ['worlds', 'Worlds'],
  ['environment', 'Worlds'],
  ['environments', 'Worlds'],
  ['locations', 'Worlds'],
  ['buildings', 'Worlds'],
  ['architecture', 'Worlds'],

  ['effects', 'Effects'],
  ['effects & overlays', 'Effects'],
  ['vfx', 'Effects'],
  ['particles', 'Effects'],
  ['weather', 'Effects'],
  ['fx', 'Effects'],

  ['overlays', 'Overlays'],
  ['lighting effects', 'Overlays'],
  ['hud', 'Overlays'],
]);

const DEFAULT_SUBCATEGORY_BY_CATEGORY = {
  Characters: 'Heroes',
  NPCs: 'NPCs',
  Animals: 'Creatures',
  Companions: 'Companions',
  Mounts: 'Mounts',
  Vehicles: 'Vehicles',
  Weapons: 'Melee & Ranged',
  Tools: 'Utility Tools',
  Costumes: 'Outfits',
  'Packs & Gear': 'Backpacks',
  Lighting: 'Lamps & Fires',
  Props: 'World Props',
  Backgrounds: 'Backdrops',
  Worlds: 'Environments',
  Effects: 'Atmospheric FX',
  Overlays: 'Screen Overlays',
};

function normalizeCategoryName(rawCategory, assetRole, anchor, name = '', subCategory = '') {
  const base = parseBaseCategoryName(rawCategory);
  const key = base.toLowerCase();
  const combined = `${key} ${String(subCategory || '').toLowerCase()} ${String(name || '').toLowerCase()}`;
  if (/(2\s*wheeler|two\s*wheeler|bike|motorcycle|scooter|bicycle|vehicle|car|boat)/i.test(combined) && !ASSET_CATEGORIES.includes(base)) {
    return 'Vehicles';
  }
  if (ASSET_CATEGORIES.includes(base)) return base;
  if (CATEGORY_ALIAS_MAP.has(key)) {
    const mapped = CATEGORY_ALIAS_MAP.get(key);
    if (mapped === 'Characters' && assetRole === 'equipment') return 'Costumes';
    return mapped;
  }
  if (assetRole === 'background') return /\b(world|environment|city|village|dungeon|room)\b/i.test(combined) ? 'Worlds' : 'Backgrounds';
  if (assetRole === 'overlay') return /\b(overlay|hud|frame|vignette|filter)\b/i.test(combined) ? 'Overlays' : 'Effects';
  if (assetRole === 'character') {
    if (/\b(wolf|deer|stag|panda|bear|frog|owl|fox|lion|tiger|dog|cat|animal)\b/i.test(combined)) return 'Animals';
    return 'Characters';
  }
  if (anchor === 'saddleWorld') return 'Mounts';
  if (anchor === 'headWorld' || anchor === 'torsoWorld') return 'Costumes';
  if (anchor === 'groundWorld') return 'Props';
  return 'Weapons';
}

function normalizeSubCategoryName(rawSubCategory, rawCategory, category, name) {
  const sub = String(rawSubCategory || '').trim();
  const rawCatLower = String(rawCategory || '').trim().toLowerCase();
  const subLower = sub.toLowerCase();
  const nameLower = String(name || '').trim().toLowerCase();
  const combined = `${rawCatLower} ${subLower} ${nameLower}`;

  if (category === 'Vehicles') {
    if (/(2\s*wheeler|two\s*wheeler|bike|motorcycle|scooter|bicycle)/i.test(combined)) {
      return '2 Wheelers';
    }
  }
  if (category === 'Animals' && (!sub || subLower === 'custom' || subLower === 'animals')) {
    return 'Wildlife';
  }
  if (category === 'Characters' && (rawCatLower === 'anatomy & biology' || rawCatLower === 'anatomy')) {
    if (!sub || subLower === 'custom' || subLower === 'anatomy & biology') {
      return 'Anatomy & Figures';
    }
  }
  if (!sub || subLower === 'custom' || subLower === 'groundworld' || subLower === 'primarygrip') {
    return DEFAULT_SUBCATEGORY_BY_CATEGORY[category] || 'General';
  }
  return sub;
}

function normalizeAssetRoleValue(rawRole, category) {
  if (ASSET_ROLES.includes(rawRole)) return rawRole;
  if (category === 'Backgrounds' || category === 'Worlds') return 'background';
  if (category === 'Effects' || category === 'Overlays') return 'overlay';
  if (category === 'Characters' || category === 'NPCs' || category === 'Animals') return 'character';
  return 'equipment';
}

function normalizeAssetTags(rawTags, name, subCategory, assetRole) {
  const tagSet = new Set();
  if (Array.isArray(rawTags)) {
    for (const t of rawTags) {
      const cleaned = String(t || '').trim().toLowerCase();
      if (cleaned) tagSet.add(cleaned);
    }
  }
  const nameLower = String(name || '').trim().toLowerCase();
  if (nameLower) tagSet.add(nameLower);
  const subLower = String(subCategory || '').trim().toLowerCase();
  if (subLower) tagSet.add(subLower);
  if (assetRole) tagSet.add(assetRole);
  return Array.from(tagSet);
}

function normalizeAssetPlacement(asset) {
  const override = BUILTIN_PLACEMENT_OVERRIDES[asset?.id];
  const rawCategory = override?.category ?? asset?.category;
  const rawRole = override?.assetRole ?? asset?.assetRole;
  const category = normalizeCategoryName(rawCategory, rawRole, asset?.anchor, asset?.name, asset?.subCategory);
  const assetRole = normalizeAssetRoleValue(rawRole, category);
  const subCategory = override?.subCategory ?? normalizeSubCategoryName(asset?.subCategory, asset?.category, category, asset?.name);
  const tags = normalizeAssetTags(asset?.tags, asset?.name, subCategory, assetRole);
  return {
    ...asset,
    assetRole,
    category,
    subCategory,
    tags,
  };
}

export function getAssetCatalog() {
  const custom = readStoredCustomAssets();
  const deletedBuiltins = readDeletedBuiltinIds();
  const byId = new Map();
  for (const asset of BUILTIN_ASSETS) {
    if (deletedBuiltins.has(asset.id)) continue;
    byId.set(asset.id, normalizeAssetPlacement({ ...asset, createdAt: asset.createdAt ?? 0 }));
  }
  for (const asset of custom) {
    const rawCode = typeof asset.drawCode === 'string' ? asset.drawCode : '';
    const declaresNone = /^\s*\/\/\s*@(?:actions?|states?)\s*:\s*(?:none|static\s*only|no\s*actions?)\b/im.test(rawCode);
    const extractedActs = rawCode ? extractActionsFromDrawCode(rawCode) : [];
    const resolvedActions = declaresNone
      ? []
      : extractedActs.length > 0
      ? extractedActs
      : Array.isArray(asset.supportedActions)
      ? asset.supportedActions
      : [];
    byId.set(
      asset.id,
      normalizeAssetPlacement({
        ...asset,
        assetRole: ASSET_ROLES.includes(asset.assetRole) ? asset.assetRole : 'equipment',
        isCustom: !asset.builtInKind || Boolean(rawCode.trim()),
        createdAt: inferAssetCreatedAt(asset),
        transform: {
          offsetX: Number(asset?.transform?.offsetX) || 0,
          offsetY: Number(asset?.transform?.offsetY) || 0,
          scale: Number(asset?.transform?.scale) > 0 ? Number(asset.transform.scale) : 1,
          rotationDeg: Number(asset?.transform?.rotationDeg) || 0,
        },
        tags: Array.isArray(asset.tags) ? asset.tags : [],
        supportedActions: resolvedActions,
        moods: Array.isArray(asset.moods) ? asset.moods : ['forest_calm', 'horror', 'fantasy'],
      })
    );
  }
  return Array.from(byId.values());
}

export function saveCustomAsset(assetInput) {
  const name = String(assetInput?.name || '').trim();
  if (!name) {
    throw new Error('Asset name is required.');
  }
  const isBuiltinOverride = Boolean(
    assetInput?.id && BUILTIN_ASSETS.some((b) => b.id === assetInput.id)
  );
  const rawCodeCheck = String(assetInput?.drawCode || '').trim();
  if (rawCodeCheck) {
    const compiled = compileCustomDrawCode(rawCodeCheck);
    if (compiled.error || !compiled.fn) {
      throw new Error(`Invalid canvas drawing code: ${compiled.error}`);
    }
  } else if (!isBuiltinOverride) {
    throw new Error('Invalid canvas drawing code: code is empty.');
  }

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'custom_asset';

  const id =
    assetInput.id && (assetInput.isCustom || isBuiltinOverride)
      ? assetInput.id
      : `custom_${slug}_${Date.now().toString(36)}`;
  const tags = Array.isArray(assetInput.tags)
    ? assetInput.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
    : String(assetInput.tags || '')
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);

  if (!tags.includes(name.toLowerCase())) {
    tags.unshift(name.toLowerCase());
  }

  const normalizedPlacement = normalizeAssetPlacement({
    id,
    name,
    assetRole: assetInput.assetRole,
    category: assetInput.category,
    subCategory: assetInput.subCategory,
    anchor: assetInput.anchor,
    tags,
  });
  const category = normalizedPlacement.category;
  const subCategory = normalizedPlacement.subCategory;

  // Ensure canonical category/sub-category folder is also registered in folder structure
  createCustomFolder(category, subCategory);

  const existingPrev = readStoredCustomAssets().find((item) => item.id === id);
  const rawDraw = String(assetInput.drawCode || '');
  const declaresNone = /^\s*\/\/\s*@(?:actions?|states?)\s*:\s*(?:none|static\s*only|no\s*actions?)\b/im.test(rawDraw);
  const extractedFromCode = extractActionsFromDrawCode(rawDraw);
  const saved = {
    id,
    name,
    assetRole: normalizedPlacement.assetRole,
    category,
    subCategory,
    tags: normalizedPlacement.tags,
    gripType: String(assetInput.gripType || 'single_hand'),
    anchor: String(assetInput.anchor || 'primaryGrip'),
    supportedActions: declaresNone
      ? []
      : extractedFromCode.length > 0
      ? extractedFromCode
      : Array.isArray(assetInput.supportedActions)
      ? assetInput.supportedActions
      : [],
    moods: Array.isArray(assetInput.moods) && assetInput.moods.length
      ? assetInput.moods
      : ['forest_calm', 'horror', 'fantasy'],
    description: String(assetInput.description || 'Custom procedural canvas asset created in Asset Lab.').trim(),
    transform: {
      offsetX: Number(assetInput?.transform?.offsetX) || 0,
      offsetY: Number(assetInput?.transform?.offsetY) || 0,
      scale: Number(assetInput?.transform?.scale) > 0 ? Number(assetInput.transform.scale) : 1,
      rotationDeg: Number(assetInput?.transform?.rotationDeg) || 0,
    },
    drawCode: String(assetInput.drawCode || ''),
    ...(isBuiltinOverride && !rawCodeCheck
      ? { builtInKind: BUILTIN_ASSETS.find((b) => b.id === id)?.builtInKind }
      : {}),
    ...(typeof assetInput.drawCode3D === 'string' && assetInput.drawCode3D.trim()
      ? { drawCode3D: String(assetInput.drawCode3D) }
      : {}),
    isCustom: !isBuiltinOverride || Boolean(rawCodeCheck),
    createdAt: existingPrev?.createdAt || assetInput.createdAt || Date.now(),
  };

  const existing = readStoredCustomAssets().filter((item) => item.id !== saved.id);
  existing.push(saved);
  writeStoredCustomAssets(existing);
  return saved;
}

export function deleteCustomAsset(assetId) {
  const next = readStoredCustomAssets().filter((item) => item.id !== assetId);
  writeStoredCustomAssets(next);
  if (BUILTIN_ASSETS.some((b) => b.id === assetId)) {
    const deleted = readDeletedBuiltinIds();
    deleted.add(assetId);
    writeDeletedBuiltinIds(deleted);
  }
  return getAssetCatalog();
}

export function clearCustomAssets() {
  writeStoredCustomAssets([]);
  return getAssetCatalog();
}

export function exportCustomAssetsJson() {
  return JSON.stringify(readStoredCustomAssets(), null, 2);
}

export function importCustomAssetsJson(rawText) {
  const parsed = JSON.parse(String(rawText || ''));
  if (!Array.isArray(parsed)) {
    throw new Error('Asset library JSON must be an array of asset objects.');
  }
  const existing = readStoredCustomAssets();
  const byId = new Map(existing.map((a) => [a.id, a]));
  for (const item of parsed) {
    if (!item || typeof item !== 'object' || !item.name || !item.drawCode) continue;
    const saved = saveCustomAsset({ ...item, isCustom: true });
    byId.set(saved.id, saved);
  }
  return getAssetCatalog();
}
