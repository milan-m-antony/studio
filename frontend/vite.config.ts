import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

let ollamaStartPromise: Promise<boolean> | null = null;
let ttsStartPromise: Promise<boolean> | null = null;
let ollamaLastFailedAt = 0;
let ttsLastFailedAt = 0;

function pingLocalEndpoint(url: string, timeoutMs = 900): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      res.resume();
      resolve((res.statusCode ?? 500) < 500);
    });
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
  });
}

function findOllamaBinary(): { bin: string; args: string[] } {
  if (process.platform === 'win32') {
    const localApp = process.env.LOCALAPPDATA || '';
    const trayApp = path.join(localApp, 'Programs', 'Ollama', 'ollama app.exe');
    if (localApp && fs.existsSync(trayApp)) {
      return { bin: trayApp, args: [] };
    }
    const cliExe = path.join(localApp, 'Programs', 'Ollama', 'ollama.exe');
    if (localApp && fs.existsSync(cliExe)) {
      return { bin: cliExe, args: ['serve'] };
    }
  }
  return { bin: 'ollama', args: ['serve'] };
}

async function ensureOllamaRunning(): Promise<boolean> {
  if (await pingLocalEndpoint('http://127.0.0.1:11434/api/tags', 800)) return true;
  if (ollamaStartPromise) return ollamaStartPromise;
  if (Date.now() - ollamaLastFailedAt < 30000) return false;

  const { bin, args } = findOllamaBinary();
  if (process.platform === 'win32' && bin === 'ollama') {
    // Avoid repeatedly spawning failing console probes when Ollama is not installed at standard path
    ollamaLastFailedAt = Date.now();
    return false;
  }

  ollamaStartPromise = (async () => {
    try {
      const child = spawn(bin, args, {
        detached: false,
        stdio: 'ignore',
        windowsHide: true,
        shell: false,
      });
      child.unref();
    } catch {
      ollamaLastFailedAt = Date.now();
      return false;
    }

    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 600));
      if (await pingLocalEndpoint('http://127.0.0.1:11434/api/tags', 1000)) return true;
    }
    ollamaLastFailedAt = Date.now();
    return false;
  })().finally(() => {
    ollamaStartPromise = null;
  });

  return ollamaStartPromise;
}

function findBackendPython(backendDir: string): string {
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(backendDir, '.venv', 'Scripts', 'pythonw.exe'),
          path.join(backendDir, '.venv', 'Scripts', 'python.exe'),
          'pythonw',
          'python',
          'python3',
        ]
      : [
          path.join(backendDir, '.venv', 'bin', 'python'),
          'python3',
          'python',
        ];
  for (const c of candidates) {
    if (!path.isAbsolute(c) || fs.existsSync(c)) return c;
  }
  return process.platform === 'win32' ? 'pythonw' : 'python';
}

async function ensureTtsBackendRunning(): Promise<boolean> {
  if (await pingLocalEndpoint('http://127.0.0.1:8000/api/health', 700)) return true;
  if (ttsStartPromise) return ttsStartPromise;
  if (Date.now() - ttsLastFailedAt < 25000) return false;

  ttsStartPromise = (async () => {
    const backendDir = path.resolve(__dirname, '..', 'backend');
    if (!fs.existsSync(path.join(backendDir, 'main.py'))) {
      ttsLastFailedAt = Date.now();
      return false;
    }
    try {
      const pyBin = findBackendPython(backendDir);
      const child = spawn(
        pyBin,
        ['main.py'],
        {
          cwd: backendDir,
          detached: false,
          stdio: 'ignore',
          windowsHide: true,
          shell: false,
        }
      );
      child.unref();
    } catch {
      ttsLastFailedAt = Date.now();
      return false;
    }

    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 400));
      if (await pingLocalEndpoint('http://127.0.0.1:8000/api/health', 900)) return true;
    }
    ttsLastFailedAt = Date.now();
    return false;
  })().finally(() => {
    ttsStartPromise = null;
  });

  return ttsStartPromise;
}

function ollamaAutoBridgePlugin(): Plugin {
  return {
    name: 'ollama-auto-bridge',
    configureServer(server) {
      server.middlewares.use('/ollama', async (_req, _res, next) => {
        await ensureOllamaRunning();
        next();
      });
    },
  };
}

function ttsAutoBridgePlugin(): Plugin {
  return {
    name: 'tts-auto-bridge',
    configureServer(server) {
      server.middlewares.use('/api', async (_req, res, next) => {
        const ok = await ensureTtsBackendRunning();
        res.setHeader('X-Studio-TTS-Bridge', ok ? 'ready' : 'unavailable');
        next();
      });
    },
  };
}

function datasetWriterPlugin(): Plugin {
  const datasetFile = path.resolve(__dirname, '..', 'dataset', 'studio_finetune.jsonl');
  const handler = (req: any, res: any, next: () => void) => {
    const reqUrl = String(req.url || '');
    const isDatasetAppend =
      req.method === 'POST' &&
      (reqUrl === '/__studio_dataset/append' || reqUrl === '/api/dataset/append');
    if (!isDatasetAppend) {
      next();
      return;
    }
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total <= 2 * 1024 * 1024) {
        chunks.push(chunk);
      }
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const payload = JSON.parse(raw || '{}');
        const entry = payload?.record && typeof payload.record === 'object' ? payload.record : payload;
        if (!entry || typeof entry !== 'object') {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: 'Missing JSONL record' }));
          return;
        }
        fs.mkdirSync(path.dirname(datasetFile), { recursive: true });
        fs.appendFileSync(datasetFile, `${JSON.stringify(entry)}\n`, 'utf8');
        res.setHeader('Content-Type', 'application/json');
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true, path: datasetFile }));
      } catch (err) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to append dataset',
          })
        );
      }
    });
  };
  return {
    name: 'studio-dataset-writer',
    configureServer(server) {
      server.middlewares.use(handler);
    },
  };
}

function scultaApiPlugin(): Plugin {
  const modelsRoot = path.resolve(__dirname, '..', 'assets', 'models');
  const scultaDir = path.join(modelsRoot, 'sculta');
  const slugify = (s: string) =>
    String(s || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'prop';
  const recipeFor = (kw: string) => {
    const k = slugify(kw);
    if (/(cannon|howitzer|mortar)/.test(k)) {
      return [
        'barrel = cone(0.24, 0.16, 1.4, segs=24) | rot(90, 0, 0) | move(0, 0, 0.48) | mat("iron", color=(0.24, 0.25, 0.28), metallic=0.85, roughness=0.35)',
        'trunnion = cyl(0.08, 0.72, segs=16) | rot(0, 90, 0) | move(0, -0.1, 0.45) | mat("iron", color=(0.2, 0.21, 0.24), metallic=0.8)',
        'carriage = box(0.44, 0.7, 0.24) | move(0, -0.12, 0.28) | mat("oak", color=(0.45, 0.28, 0.16), roughness=0.75)',
        'wheels = cyl(0.24, 0.1, segs=20) | rot(0, 90, 0) | move(0.28, -0.1, 0.24) | mirror("x") | mat("oak", color=(0.38, 0.24, 0.14), roughness=0.75)',
        'cannon = barrel | add(trunnion) | add(carriage) | add(wheels) | align_z0(0)',
      ].join('\n');
    }
    if (/(rifle|musket|gun_barrel|bent_barrel)/.test(k)) {
      return [
        'stock = box(0.09, 0.68, 0.16) | move(0, -0.25, 0.14) | mat("walnut", color=(0.42, 0.24, 0.14), roughness=0.65)',
        'receiver = box(0.08, 0.32, 0.12) | move(0, 0.18, 0.19) | mat("steel", color=(0.32, 0.34, 0.38), metallic=0.85, roughness=0.3)',
        'bent = arc_tube(center=(0.22, 0.56, 0.19), rx=0.22, rz=0.22, start=-90, end=15, r=0.035) | mat("steel", color=(0.3, 0.32, 0.36), metallic=0.9, roughness=0.25)',
        'rifle = stock | add(receiver) | add(bent) | align_z0(0)',
      ].join('\n');
    }
    if (k.includes('manhole')) {
      return [
        'disc = cyl(0.45, 0.08, segs=32) | bevel("top_rim", 0.015) | mat("cast_iron", color=(0.26, 0.27, 0.3), metallic=0.8, roughness=0.45)',
        'ring = pipe(0.36, 0.31, 0.025) | move(0, 0, 0.04) | mat("cast_iron", color=(0.22, 0.23, 0.26), metallic=0.8)',
        'slot = box(0.12, 0.04, 0.05) | move(0.28, 0, 0.03)',
        'cover = disc | add(ring) | cut(slot) | align_z0(0)',
      ].join('\n');
    }
    if (/(mug|cup|stein|beer)/.test(k)) {
      return [
        'body = cyl(0.22, 0.46, segs=24) | shell(0.028, open_top=True) | bevel("top_rim", 0.008) | mat("ceramic", color=(0.82, 0.62, 0.25), roughness=0.35)',
        'handle = arc_tube(center=(0.22, 0, 0.23), rx=0.11, rz=0.13, start=-85, end=85, r=0.028) | mat("ceramic", color=(0.78, 0.58, 0.22), roughness=0.35)',
        'mug = body | add(handle) | align_z0(0)',
      ].join('\n');
    }
    if (/(window|porthole)/.test(k)) {
      return [
        'frame = box(0.68, 0.14, 0.86) | bevel("all", 0.03) | mat("cabin", color=(0.82, 0.84, 0.88), roughness=0.4)',
        'opening = cyl(0.24, 0.3, segs=24) | rot(90, 0, 0)',
        'window = frame | cut(opening) | align_z0(0)',
      ].join('\n');
    }
    if (/(furnace|oven|kiln|stove)/.test(k)) {
      return [
        'body = box(0.95, 0.85, 1.05) | mat("brick", color=(0.56, 0.25, 0.2), roughness=0.8)',
        'firebox = box(0.46, 0.65, 0.42) | move(0, -0.22, 0.34)',
        'chimney = cyl(0.14, 0.55, segs=16) | move(0, 0, 0.78) | mat("iron", color=(0.22, 0.22, 0.25), metallic=0.8)',
        'furnace = body | cut(firebox) | add(chimney) | align_z0(0)',
      ].join('\n');
    }
    return [
      'base = box(0.7, 0.7, 0.7) | bevel("all", 0.03) | mat("metal", color=(0.52, 0.55, 0.6), metallic=0.65, roughness=0.4)',
      'bore = cyl(0.18, 0.8, segs=20)',
      'prop = base | cut(bore) | align_z0(0)',
    ].join('\n');
  };

  return {
    name: 'studio-sculta-bridge',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const reqUrl = String(req.url || '');
        if (req.method === 'GET' && reqUrl === '/api/models/list') {
          const files: string[] = [];
          const walk = (dir: string) => {
            if (!fs.existsSync(dir)) return;
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
              const full = path.join(dir, entry.name);
              if (entry.isDirectory()) walk(full);
              else if (entry.name.toLowerCase().endsWith('.glb')) {
                files.push(path.relative(modelsRoot, full).replace(/\\/g, '/'));
              }
            }
          };
          walk(modelsRoot);
          res.setHeader('Content-Type', 'application/json');
          res.statusCode = 200;
          res.end(JSON.stringify({ files }));
          return;
        }
        if (req.method === 'GET' && reqUrl.startsWith('/api/models/file/')) {
          const rel = decodeURIComponent(reqUrl.slice('/api/models/file/'.length).split('?')[0]);
          const target = path.resolve(modelsRoot, rel);
          if (target.startsWith(modelsRoot) && fs.existsSync(target) && fs.statSync(target).isFile()) {
            const ext = path.extname(target).toLowerCase();
            res.setHeader(
              'Content-Type',
              ext === '.glb' ? 'model/gltf-binary' : ext === '.svg' ? 'image/svg+xml' : 'application/octet-stream'
            );
            fs.createReadStream(target).pipe(res);
            return;
          }
        }
        if (req.method === 'POST' && reqUrl === '/api/models/sculta') {
          const chunks: Buffer[] = [];
          req.on('data', (c: Buffer) => chunks.push(c));
          req.on('end', () => {
            try {
              const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
              const kw = String(body?.keyword || 'cannon').trim() || 'cannon';
              const slug = slugify(kw);
              fs.mkdirSync(scultaDir, { recursive: true });
              const glbOut = path.join(scultaDir, `${slug}.glb`);
              const svgOut = path.join(scultaDir, `${slug}.svg`);
              const code = String(body?.sculta_code || '').trim() || recipeFor(kw);
              const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
              const args = ['-y', 'sculta-3d@0.4.7', 'eval', '--strict', '--out', glbOut];
              if (body?.include_svg !== false) args.push('--draw', svgOut);
              const child = spawn(npxBin, args, {
                windowsHide: true,
                shell: process.platform === 'win32',
                stdio: ['pipe', 'pipe', 'pipe'],
              });
              let outTxt = '';
              let errTxt = '';
              child.stdout?.on('data', (d) => { outTxt += String(d); });
              child.stderr?.on('data', (d) => { errTxt += String(d); });
              child.on('close', (exitCode) => {
                res.setHeader('Content-Type', 'application/json');
                if (exitCode !== 0 || !fs.existsSync(glbOut)) {
                  res.statusCode = 422;
                  res.end(JSON.stringify({ detail: errTxt || outTxt || 'Sculta-3D generation failed.' }));
                  return;
                }
                res.statusCode = 200;
                res.end(
                  JSON.stringify({
                    id: slug,
                    keyword: kw,
                    file: `sculta/${slug}.glb`,
                    urlPath: `/api/models/file/sculta/${slug}.glb`,
                    svgUrlPath: fs.existsSync(svgOut) ? `/api/models/file/sculta/${slug}.svg` : undefined,
                    watertight: outTxt.includes('WT=ok'),
                    source: 'sculta_3d',
                    license: 'CC0',
                    author: 'Sculta-3D',
                    title: kw,
                    code,
                  })
                );
              });
              child.stdin?.write(code);
              child.stdin?.end();
            } catch (err) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ detail: err instanceof Error ? err.message : 'Sculta error' }));
            }
          });
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), scultaApiPlugin(), datasetWriterPlugin(), ollamaAutoBridgePlugin(), ttsAutoBridgePlugin()],
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('three') || id.includes('@react-three')) return 'vendor-three';
            if (id.includes('react') || id.includes('lucide-react')) return 'vendor-ui';
            return 'vendor-misc';
          }
          if (id.includes('/src/procedural/director/')) return 'studio-director';
          if (
            id.includes('/src/procedural/engine/') ||
            id.includes('/src/procedural/assets/') ||
            id.includes('/src/procedural/export/')
          ) {
            return 'studio-engine';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        timeout: 180000,
        proxyTimeout: 180000,
      },
      '/ollama': {
        target: 'http://127.0.0.1:11434',
        changeOrigin: true,
        timeout: 120000,
        proxyTimeout: 120000,
        rewrite: (reqPath) => reqPath.replace(/^\/ollama/, ''),
      },
    },
  },
});
