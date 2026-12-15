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
  const foundMap = new Map();
  const addAction = (rawLabel) => {
    const clean = String(rawLabel || '').trim();
    if (!clean) return;
    const low = clean.toLowerCase();
    if (IGNORED_ACTION_TOKENS.has(low)) return;
    if (!foundMap.has(low)) {
      foundMap.set(low, clean.charAt(0).toUpperCase() + clean.slice(1));
    }
  };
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
      addAction(it[1]);
    }
  }
  if (foundMap.size > 0) {
    return Array.from(foundMap.values());
  }

  const tagMatch = code.match(/(?:^|\n)\s*(?:\/\/|\*)?\s*@(?:actions?|states?)(?:\s*:\s*|\s+)([^\r\n]+)/i);
  if (tagMatch) {
    const rawTag = tagMatch[1].replace(/\*\/\s*$/, '').trim();
    if (/^(none|static\s*only|no\s*actions?)$/i.test(rawTag)) {
      return [];
    }
    for (const part of rawTag.split(/[|,;/]+/)) {
      addAction(part);
    }
  }

  const eqRe = /\b(?:action|act|stateName|state\.action|state\.state|helpers\.action)\s*===?\s*['"]([a-zA-Z0-9_-]{2,28})['"]/g;
  let m;
  while ((m = eqRe.exec(withoutBlockComments)) !== null) {
    const prefix = withoutBlockComments.slice(Math.max(0, m.index - 10), m.index);
    if (/\btypeof\s+$/.test(prefix)) continue;
    addAction(m[1]);
  }

  const includesRe = /\b(?:action|act|stateName)\s*\.includes\(\s*['"]([a-zA-Z0-9_-]{2,28})['"]\s*\)/g;
  while ((m = includesRe.exec(withoutBlockComments)) !== null) {
    addAction(m[1]);
  }

  const caseRe = /\bcase\s+['"]([a-zA-Z0-9_-]{2,24})['"]\s*:/g;
  while ((m = caseRe.exec(withoutBlockComments)) !== null) {
    addAction(m[1]);
  }

  return Array.from(foundMap.values());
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

const CUTOUT_STARRED_PRUNE_FLAG = 'studio_cutout_starred_pruned_v1';
const CUTOUT_STARRED_STYLE_UPGRADE_FLAG = 'studio_cutout_starred_styled_v1';

const NEUTRAL_INK_HEXES = new Set(['#000000', '#111111', '#090d16', '#0f172a', '#1c1917', '#18181b', '#020617', '#ffffff', '#f8fafc']);

function extractPaletteHexesFromCode(drawCode) {
  const matches = String(drawCode || '').match(/#[0-9a-fA-F]{6}\b/g) || [];
  const unique = [];
  for (const raw of matches) {
    const hex = raw.toLowerCase();
    if (NEUTRAL_INK_HEXES.has(hex) || unique.includes(hex)) continue;
    unique.push(hex);
    if (unique.length >= 6) break;
  }
  return unique;
}

function buildCutoutUpgradedDrawCode(asset) {
  const existingCode = String(asset?.drawCode || '').trim();
  if (!existingCode || /@format\s*:\s*cutout_25d/i.test(existingCode) || /drawBeanPuppet\s*\(/i.test(existingCode)) {
    return existingCode;
  }
  const role = normalizeAssetRoleValue(asset?.assetRole, asset?.category);
  const name = String(asset?.name || 'Custom Asset').replace(/[^\w\s-]/g, '').trim() || 'Custom Asset';
  const slug = name.toLowerCase();
  const actions = Array.isArray(asset?.supportedActions) && asset.supportedActions.length > 0
    ? asset.supportedActions
    : extractActionsFromDrawCode(existingCode);
  const actHeader = actions.length > 0 ? actions.join(', ') : role === 'background' ? 'Static, Pan' : role === 'overlay' ? 'Light, Pulse' : 'Idle, Walk, React';
  const hexes = extractPaletteHexesFromCode(existingCode);
  const c1 = hexes[0] || '#78350f';
  const c2 = hexes[1] || '#d97706';
  const c3 = hexes[2] || '#38bdf8';

  if (role === 'background') {
    const isNight = /\b(night|moon|midnight|dark|space|cosmic|horror|shadow)\b/.test(slug);
    const isWorkshop = /\b(workshop|lab|foundry|forge|kitchen|library|study|indoor|room|garage)\b/.test(slug);
    const isForest = /\b(forest|wood|clearing|glade|jungle|swamp|tree|pine)\b/.test(slug);
    const skyTop = isNight ? '#0f172a' : isForest ? '#38bdf8' : isWorkshop ? '#7c2d12' : '#4fa3d1';
    const skyBot = isNight ? '#1e293b' : isForest ? '#fef3c7' : isWorkshop ? '#f59e0b' : '#fde68a';
    const wallLeft = isWorkshop ? '#78350f' : isNight ? '#1e293b' : c1;
    const wallRight = isWorkshop ? '#92400e' : isNight ? '#334155' : c2;
    return [
      `// @name: ${name}`,
      `// @role: background`,
      `// @format: cutout_25d`,
      `// @actions: ${actHeader}`,
      `// @anchor: groundWorld`,
      `const w = width || 1080; const h = height || 1920; const gy = groundY || h * 0.68; const tm = t || 0;`,
      `const act = String(action || state?.action || 'pan').toLowerCase();`,
      `const camShift = ((camX || 0) + (act.includes('pan') ? Math.sin(tm * 0.5) * 40 : 0)) * 0.35;`,
      `ctx.save();`,
      `const sky = ctx.createLinearGradient(0, -h * 0.35, 0, gy + 40);`,
      `sky.addColorStop(0, '${skyTop}'); sky.addColorStop(0.75, '${skyBot}'); sky.addColorStop(1, '#fde68a');`,
      `ctx.fillStyle = sky; ctx.fillRect(-w * 0.45, -h * 0.35, w * 1.9, gy + h * 0.45);`,
      // Sculpted multi-puff clouds
      `const cloudCol = '${isNight ? 'rgba(148,163,184,0.34)' : 'rgba(254,243,199,0.88)'}';`,
      `[0.2, 0.72].forEach((cxPct, ci) => {`,
      `  const cx = ((cxPct * w - tm * (10 + ci * 5) - camShift * 0.25) % (w * 1.5)) - w * 0.15;`,
      `  const cy = h * (0.14 + ci * 0.08);`,
      `  ctx.fillStyle = cloudCol; ctx.strokeStyle = '#1c1917'; ctx.lineWidth = 3.5;`,
      `  ctx.beginPath(); ctx.arc(cx, cy, 52, Math.PI, 0); ctx.arc(cx + 58, cy - 10, 62, Math.PI, 0); ctx.arc(cx + 116, cy + 4, 46, Math.PI, 0);`,
      `  ctx.lineTo(cx + 162, cy + 16); ctx.lineTo(cx - 52, cy + 16); ctx.closePath(); ctx.fill(); ctx.stroke();`,
      `});`,
      // Far horizon hills
      `ctx.fillStyle = '${isNight ? '#0f172a' : isForest ? '#365314' : '#b45309'}'; ctx.strokeStyle = '#1c1917'; ctx.lineWidth = 4;`,
      `ctx.beginPath(); ctx.moveTo(-w * 0.45, gy); ctx.lineTo(-w * 0.1, gy - h * 0.16); ctx.lineTo(w * 0.28, gy - h * 0.09); ctx.lineTo(w * 0.62, gy - h * 0.18); ctx.lineTo(w * 1.45, gy); ctx.closePath(); ctx.fill(); ctx.stroke();`,
      // 1-point perspective side structures converging to center vanishing point
      `[[true, '${wallLeft}'], [false, '${wallRight}']].forEach(([isL, col]) => {`,
      `  const xo = isL ? -w * 0.12 - camShift * 0.4 : w * 1.12 - camShift * 0.4;`,
      `  const xi = isL ? w * 0.30 - camShift * 0.4 : w * 0.70 - camShift * 0.4;`,
      `  ctx.fillStyle = col; ctx.strokeStyle = '#1c1917'; ctx.lineWidth = 5;`,
      `  ctx.beginPath(); ctx.moveTo(xo, h * 0.32); ctx.lineTo(xi, h * 0.48); ctx.lineTo(xi, gy); ctx.lineTo(xo, gy + h * 0.08); ctx.closePath(); ctx.fill(); ctx.stroke();`,
      `  const wx = isL ? w * 0.10 - camShift * 0.4 : w * 0.80 - camShift * 0.4;`,
      `  ctx.fillStyle = 'rgba(253,224,71,0.5)'; ctx.fillRect(wx, h * 0.47, w * 0.09, h * 0.07); ctx.strokeRect(wx, h * 0.47, w * 0.09, h * 0.07);`,
      `});`,
      // Perspective ground track
      `const gGrad = ctx.createLinearGradient(0, gy, 0, h * 1.35);`,
      `gGrad.addColorStop(0, '${isNight ? '#1e293b' : isForest ? '#65a30d' : '#d6b374'}'); gGrad.addColorStop(1, '${isNight ? '#090d16' : isForest ? '#365314' : '#9c6b3e'}');`,
      `ctx.fillStyle = gGrad; ctx.fillRect(-w * 0.45, gy, w * 1.9, h * 0.68);`,
      `ctx.strokeStyle = 'rgba(28,25,23,0.35)'; ctx.lineWidth = 4;`,
      `ctx.beginPath(); ctx.moveTo(w * 0.46 - camShift * 0.25, gy); ctx.lineTo(w * 0.14 - camShift * 0.5, h * 1.3); ctx.moveTo(w * 0.54 - camShift * 0.25, gy); ctx.lineTo(w * 0.86 - camShift * 0.5, h * 1.3); ctx.stroke();`,
      `ctx.restore();`,
    ].join('\n');
  }

  if (role === 'character') {
    const isQuadruped = /\b(horse|mustang|steed|pony|dog|wolf|puppy|dragon|wyvern|frog|panda|bear|lion|tiger|deer|cat|bird|peacock|eagle|animal|beast|creature)\b/.test(slug);
    if (isQuadruped) {
      const isDragon = /\b(dragon|wyvern|drake)\b/.test(slug);
      const isBird = /\b(bird|peacock|eagle|owl|hawk|crow)\b/.test(slug);
      const coatMain = isDragon ? '#dc2626' : isBird ? '#0284c7' : c1;
      const coatHi = isDragon ? '#f97316' : c2;
      return [
        `// @name: ${name}`,
        `// @role: character`,
        `// @format: cutout_25d`,
        `// @actions: ${actHeader}`,
        `// @anchor: groundWorld`,
        `const s = (typeof scale === 'number' && scale > 0) ? scale : 1;`,
        `const tm = (typeof t === 'number' && Number.isFinite(t)) ? t : 0;`,
        `const act = String(action || state?.action || 'idle').toLowerCase();`,
        `const isMove = /walk|run|gallop|trot|hop/.test(act);`,
        `const isShock = /shock|stumble|scare|hurt/.test(act);`,
        `const isAct = /attack|roar|fire|rear|buck|fly/.test(act);`,
        `const bob = isMove ? Math.abs(Math.sin(tm * 9)) * 7 * s : Math.sin(tm * 2.6) * 2 * s;`,
        `const blink = (tm % 3.2) > 3.04;`,
        `ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';`,
        `ctx.fillStyle = 'rgba(0,0,0,0.24)'; ctx.beginPath(); ctx.ellipse(0, 0, 34 * s, 7 * s, 0, 0, Math.PI * 2); ctx.fill();`,
        // 2-joint cutout legs
        `[-18, -8, 12, 22].forEach((lx, i) => {`,
        `  const sw = isMove ? Math.sin(tm * 10 + i * 1.55) * 10 * s : 0;`,
        `  ctx.strokeStyle = '#1c1917'; ctx.lineWidth = 4.6 * s;`,
        `  ctx.beginPath(); ctx.moveTo(lx * s, -28 * s - bob); ctx.lineTo((lx + sw * 0.5) * s, -14 * s - bob * 0.5); ctx.lineTo((lx + sw) * s, -2 * s); ctx.stroke();`,
        `});`,
        // Cel capsule torso + wing/mane accent + bold #1c1917 ink contour
        `ctx.fillStyle = '${coatMain}'; ctx.strokeStyle = '#1c1917'; ctx.lineWidth = 4 * s;`,
        `ctx.beginPath(); ctx.roundRect(-28 * s, -54 * s - bob, 56 * s, 30 * s, 14 * s); ctx.fill(); ctx.stroke();`,
        ...(isDragon || isBird ? [
          `const fl = isAct ? Math.sin(tm * 12) * 16 * s : Math.sin(tm * 3) * 4 * s;`,
          `ctx.fillStyle = '${coatHi}'; ctx.beginPath(); ctx.moveTo(-6 * s, -48 * s - bob); ctx.lineTo(-26 * s, -74 * s - bob + fl); ctx.lineTo(10 * s, -56 * s - bob); ctx.closePath(); ctx.fill(); ctx.stroke();`,
        ] : []),
        // Expressive cutout head + live blink
        `const hy = -66 * s - bob - (isAct ? 6 * s : 0); const hx = 24 * s;`,
        `ctx.fillStyle = '${coatMain}'; ctx.beginPath(); ctx.ellipse(hx, hy, 19 * s, 16 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();`,
        `ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(hx + 7 * s, hy - 3 * s, blink ? 1 * s : 5.5 * s, 0, Math.PI * 2); ctx.fill(); if (!blink) ctx.stroke();`,
        `if (!blink) { ctx.fillStyle = '#1c1917'; ctx.beginPath(); ctx.arc(hx + (isShock ? 7 : 9) * s, hy - 3 * s, 2.3 * s, 0, Math.PI * 2); ctx.fill(); }`,
        `ctx.strokeStyle = '#1c1917'; ctx.lineWidth = 2.6 * s; ctx.beginPath(); ctx.moveTo(hx + 4 * s, hy + 6 * s); ctx.lineTo(hx + 16 * s, hy + (isAct ? 10 : 6) * s); ctx.stroke();`,
        `ctx.restore();`,
      ].join('\n');
    }

    // Humanoid Bean-Character 2D Rigged Puppet keeping asset's color palette & declared actions
    const hasHat = /\b(cowboy|sheriff|ranger|outlaw|wizard|mage|hat|cap|helmet|undertaker|chef)\b/.test(slug);
    const hatCol = /\b(outlaw|jack|undertaker|dark|ninja|shadow)\b/.test(slug) ? '#18181b' : '#78350f';
    return [
      `// @name: ${name}`,
      `// @role: character`,
      `// @format: cutout_25d`,
      `// @actions: ${actHeader}`,
      `// @anchor: groundWorld`,
      `const s = (typeof scale === 'number' && scale > 0) ? scale : 1;`,
      `const tm = (typeof t === 'number' && Number.isFinite(t)) ? t : 0;`,
      `const act = String(action || state?.action || 'idle').toLowerCase();`,
      `const isWalk = /walk|run|patrol|charge|flee/.test(act);`,
      `const isLaugh = /laugh|happy|cheer|smile|celebrate/.test(act);`,
      `const isShock = /shock|scare|hurt|cry|panic/.test(act);`,
      `const isAim = /aim|shoot|attack|punch|kick|draw|cast|heat/.test(act);`,
      `const blink = !isShock && (tm % 3.1) > 2.94;`,
      `const hopY = isLaugh ? Math.abs(Math.sin(tm * 9)) * -6 * s : 0;`,
      `ctx.save(); ctx.translate(0, -140 * s * 0.56 + hopY); ctx.scale(s * 0.56, s * 0.56);`,
      `ctx.lineCap = 'round'; ctx.lineJoin = 'round';`,
      `ctx.fillStyle = 'rgba(0,0,0,0.24)'; ctx.beginPath(); ctx.ellipse(0, 142, 42, 9, 0, 0, Math.PI * 2); ctx.fill();`,
      // 2-joint stick legs
      `[-20, 20].forEach((hx, li) => {`,
      `  const sw = isWalk ? Math.sin(tm * 9 + li * Math.PI) * 0.42 : 0;`,
      `  const kx = hx + Math.cos(Math.PI / 2 + sw) * 36; const ky = 65 + Math.sin(Math.PI / 2 + sw) * 36;`,
      `  const ax = kx + Math.cos(Math.PI / 2 + sw * 0.8 + 0.1) * 35; const ay = ky + Math.sin(Math.PI / 2 + sw * 0.8 + 0.1) * 35;`,
      `  ctx.strokeStyle = '#1c1917'; ctx.lineWidth = 8.5; ctx.beginPath(); ctx.moveTo(hx, 65); ctx.lineTo(kx, ky); ctx.lineTo(ax, ay); ctx.stroke();`,
      `  ctx.fillStyle = '#451a03'; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(ax - 12, ay - 7, 30, 16, 6); ctx.fill(); ctx.stroke();`,
      `});`,
      // Pill/Capsule torso with asset palette
      `ctx.fillStyle = '${c1}'; ctx.strokeStyle = '#1c1917'; ctx.lineWidth = 5;`,
      `ctx.beginPath(); ctx.roundRect(-46, -34, 92, 106, 40); ctx.fill(); ctx.stroke();`,
      `ctx.fillStyle = '${c2}'; ctx.beginPath(); ctx.moveTo(-20, -34); ctx.lineTo(20, -34); ctx.lineTo(0, 14); ctx.closePath(); ctx.fill(); ctx.stroke();`,
      // 2-joint stick arms
      `[-44, 44].forEach((sx, ai) => {`,
      `  const ang = ai === 1 ? (isAim ? -0.15 : isLaugh ? -1.1 + Math.sin(tm * 12) * 0.25 : 1.7) : (isWalk ? 1.57 + Math.sin(tm * 9) * 0.35 : 1.65);`,
      `  const ex = sx + Math.cos(ang) * 25; const ey = -12 + Math.sin(ang) * 25;`,
      `  const wx = ex + Math.cos(ang - 0.35) * 24; const wy = ey + Math.sin(ang - 0.35) * 24;`,
      `  ctx.strokeStyle = '#1c1917'; ctx.lineWidth = 7.5; ctx.beginPath(); ctx.moveTo(sx, -12); ctx.lineTo(ex, ey); ctx.lineTo(wx, wy); ctx.stroke();`,
      `  ctx.fillStyle = '#f5f5f4'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(wx, wy, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();`,
      `});`,
      // Oversized Bean head + blinking eyes + expressive mouth
      `ctx.translate(0, -82);`,
      `ctx.fillStyle = '#fafaf9'; ctx.strokeStyle = '#1c1917'; ctx.lineWidth = 5;`,
      `ctx.beginPath(); ctx.arc(0, 0, 56, 0, Math.PI * 2); ctx.fill(); ctx.stroke();`,
      `[-18, 18].forEach((ex) => {`,
      `  if (blink) { ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(ex - 9, -8); ctx.lineTo(ex + 9, -8); ctx.stroke(); }`,
      `  else { ctx.fillStyle = '#fff'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(ex, -8, isShock ? 13 : 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#1c1917'; ctx.beginPath(); ctx.arc(ex + 2, -8, 3.8, 0, Math.PI * 2); ctx.fill(); }`,
      `  ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(ex - 12, -23); ctx.lineTo(ex + 12, isAim ? -18 : -24); ctx.stroke();`,
      `});`,
      `ctx.lineWidth = 4; if (isLaugh) { ctx.fillStyle = '#7f1d1d'; ctx.beginPath(); ctx.arc(0, 14, 18, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke(); } else if (isShock) { ctx.fillStyle = '#1c1917'; ctx.beginPath(); ctx.ellipse(0, 20, 11, 14, 0, 0, Math.PI * 2); ctx.fill(); } else { ctx.beginPath(); ctx.arc(0, 15, 13, 0.2, Math.PI - 0.2); ctx.stroke(); }`,
      ...(hasHat ? [
        `ctx.fillStyle = '${hatCol}'; ctx.strokeStyle = '#1c1917'; ctx.lineWidth = 4.5;`,
        `ctx.beginPath(); ctx.moveTo(-40, -34); ctx.lineTo(-32, -80); ctx.lineTo(32, -80); ctx.lineTo(40, -34); ctx.closePath(); ctx.fill(); ctx.stroke();`,
        `ctx.beginPath(); ctx.ellipse(0, -34, 74, 11, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();`,
      ] : []),
      `ctx.restore();`,
    ].join('\n');
  }

  // Equipment / Prop / Overlay Cutout wrapper preserving existing procedural geometry with #1c1917 bold Cutout outline polish
  const sanitizedInner = existingCode.replace(/^\s*\/\/\s*@(?:name|role|category|anchor|gripType|actions?|format|tags|description)[^\n]*\n?/gim, '').trim();
  return [
    `// @name: ${name}`,
    `// @role: ${role}`,
    `// @format: cutout_25d`,
    `// @actions: ${actHeader}`,
    `// @anchor: ${asset?.anchor || (role === 'overlay' ? 'groundWorld' : 'primaryGrip')}`,
    `ctx.save();`,
    `ctx.lineCap = 'round'; ctx.lineJoin = 'round';`,
    sanitizedInner,
    `ctx.restore();`,
  ].join('\n');
}

/**
 * Restyles ALL ★ Starred custom & built-in assets into Studio's 2.5D Cutout / Bean-Character
 * Edutainment Shorts aesthetic (`// @format: cutout_25d`, `#1c1917` bold ink outlines,
 * 1-point perspective backgrounds, live facial acting), preserving IDs, roles, actions, & legacy backup.
 */
export function upgradeStarredAssetsToCutoutStyle({ catalog = null, assetIds = null, forceAllCustom = false } = {}) {
  const starredSet = new Set(Array.isArray(assetIds) && assetIds.length > 0 ? assetIds : getRagReferenceAssetIds());
  if (starredSet.size === 0 && !forceAllCustom) {
    return { upgradedCount: 0, skippedCount: 0, catalog: Array.isArray(catalog) ? catalog : [] };
  }

  const existingCustom = readStoredCustomAssets();
  const customById = new Map(existingCustom.map((item) => [item.id, item]));
  const targets = new Map();
  if (Array.isArray(catalog)) {
    for (const item of catalog) {
      if (item && (forceAllCustom || starredSet.has(item.id))) targets.set(item.id, item);
    }
  }
  for (const item of existingCustom) {
    if (item && (forceAllCustom || starredSet.has(item.id)) && !targets.has(item.id)) targets.set(item.id, item);
  }
  for (const b of BUILTIN_ASSETS) {
    if ((forceAllCustom || starredSet.has(b.id)) && !targets.has(b.id)) {
      targets.set(b.id, b);
    }
  }

  let upgradedCount = 0;
  let skippedCount = 0;
  for (const [id, srcAsset] of targets.entries()) {
    const rawCode = String(srcAsset.drawCode || '').trim();
    if (/@format\s*:\s*cutout_25d/i.test(rawCode) || /drawBeanPuppet\s*\(/i.test(rawCode)) {
      skippedCount += 1;
      continue;
    }
    const nextCode = buildCutoutUpgradedDrawCode(srcAsset);
    if (!nextCode) {
      skippedCount += 1;
      continue;
    }
    const updated = normalizeAssetPlacement({
      ...srcAsset,
      id,
      isCustom: true,
      legacyDrawCode: srcAsset.legacyDrawCode || rawCode,
      drawCode: nextCode,
      supportedActions:
        Array.isArray(srcAsset.supportedActions) && srcAsset.supportedActions.length > 0
          ? srcAsset.supportedActions
          : extractActionsFromDrawCode(nextCode),
    });
    customById.set(id, updated);
    upgradedCount += 1;
  }

  if (upgradedCount > 0) {
    writeStoredCustomAssets(Array.from(customById.values()));
    compiledCodeCache.clear();
  }
  return {
    upgradedCount,
    skippedCount,
    catalog: Array.from(customById.values()),
  };
}

/**
 * Removes ALL unstarred built-in and custom assets from persistent browser storage,
 * keeping strictly assets marked as ★ Starred (`getRagReferenceAssetIds()`).
 */
export function pruneUnstarredAssets({ removeAllIfNoneStarred = true } = {}) {
  const starredSet = new Set(getRagReferenceAssetIds());
  if (starredSet.size === 0 && !removeAllIfNoneStarred) {
    return getAssetCatalog();
  }
  const existingCustom = readStoredCustomAssets();
  const keptCustom = existingCustom.filter((item) => item && starredSet.has(item.id));
  writeStoredCustomAssets(keptCustom);

  const deletedBuiltins = readDeletedBuiltinIds();
  for (const b of BUILTIN_ASSETS) {
    if (!starredSet.has(b.id)) {
      deletedBuiltins.add(b.id);
    }
  }
  writeDeletedBuiltinIds(deletedBuiltins);
  return getAssetCatalog();
}

function runOnceCutoutStarredCleanup() {
  if (typeof window === 'undefined') return;
  try {
    if (!window.localStorage.getItem(CUTOUT_STARRED_PRUNE_FLAG)) {
      window.localStorage.setItem(CUTOUT_STARRED_PRUNE_FLAG, '1');
      const starredIds = getRagReferenceAssetIds();
      const starredSet = new Set(starredIds);
      // Prune all unstarred custom assets + unstarred built-in assets when browser storage has Starred refs
      if (starredIds.length > 0) {
        const existingCustom = readStoredCustomAssets();
        writeStoredCustomAssets(existingCustom.filter((item) => item && starredSet.has(item.id)));
        const deletedBuiltins = readDeletedBuiltinIds();
        for (const b of BUILTIN_ASSETS) {
          if (!starredSet.has(b.id)) deletedBuiltins.add(b.id);
        }
        writeDeletedBuiltinIds(deletedBuiltins);
      } else {
        // Even with zero starred refs, remove legacy unstarred built-ins so new Cutout library starts clean
        const deletedBuiltins = readDeletedBuiltinIds();
        for (const b of BUILTIN_ASSETS) {
          deletedBuiltins.add(b.id);
        }
        writeDeletedBuiltinIds(deletedBuiltins);
      }
    }
    if (!window.localStorage.getItem(CUTOUT_STARRED_STYLE_UPGRADE_FLAG)) {
      window.localStorage.setItem(CUTOUT_STARRED_STYLE_UPGRADE_FLAG, '1');
      upgradeStarredAssetsToCutoutStyle();
    }
  } catch {
    // ignore storage errors
  }
}

export function getAssetCatalog() {
  runOnceCutoutStarredCleanup();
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
