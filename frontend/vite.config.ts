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
        ['-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', '8000'],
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

export default defineConfig({
  plugins: [react(), datasetWriterPlugin(), ollamaAutoBridgePlugin(), ttsAutoBridgePlugin()],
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
        timeout: 60000,
        proxyTimeout: 60000,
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
