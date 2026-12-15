import type { StudioSettings } from './types';

export const API_BASE = import.meta.env.VITE_API_BASE || '';

export const api = {
  health: async () => {
    const res = await fetch(`${API_BASE}/api/health`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as { status: string; tts_ready: boolean };
  },

  getSettings: async (): Promise<StudioSettings> => {
    const res = await fetch(`${API_BASE}/api/settings`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as StudioSettings;
  },

  synthesizeTts: async (text: string, voice?: string) => {
    const res = await fetch(`${API_BASE}/api/tts/synthesize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voice }),
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const errData = await res.json();
        if (typeof errData?.detail === 'string') msg = errData.detail;
      } catch {
        // ignore parse errors
      }
      throw new Error(msg);
    }
    const arrayBuffer = await res.arrayBuffer();
    return {
      arrayBuffer,
      voice: res.headers.get('X-TTS-Voice') || voice || 'am_michael',
      duration: Number(res.headers.get('X-TTS-Duration') || 0),
    };
  },

  synthesizeKokoroBundle: async (payload: {
    text?: string;
    voice?: string;
    cues?: Array<{ start?: number; end?: number; text: string; voice?: string }>;
    speed?: number;
  }) => {
    const res = await fetch(`${API_BASE}/api/tts/kokoro_bundle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: payload.text || '',
        voice: payload.voice || 'am_michael',
        cues: payload.cues,
        speed: payload.speed ?? 1.15,
      }),
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const errData = await res.json();
        if (typeof errData?.detail === 'string') msg = errData.detail;
      } catch {
        // ignore parse errors
      }
      throw new Error(`Kokoro-82M synthesis failed: ${msg}`);
    }
    return (await res.json()) as {
      engine: string;
      license: string;
      voice: string;
      duration: number;
      wavBase64: string;
      cueTimings: Array<{
        index: number;
        text: string;
        voice: string;
        start: number;
        end: number;
        duration: number;
        wavBase64: string;
        words: Array<{ word: string; start: number; end: number }>;
      }>;
      wordTimings: Array<{ word: string; start: number; end: number }>;
    };
  },

  generateImage: async (payload: {
    prompt: string;
    apiKey: string;
    model?: 'gpt-image-1' | 'dall-e-3';
    size?: string;
    referenceImageDataUrl?: string;
  }) => {
    const res = await fetch(`${API_BASE}/api/images/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: payload.prompt,
        api_key: payload.apiKey,
        model: payload.model || 'gpt-image-1',
        size: payload.size || '1024x1536',
        reference_image_data_url: payload.referenceImageDataUrl || undefined,
      }),
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const errData = await res.json();
        if (typeof errData?.detail === 'string') msg = errData.detail;
      } catch {
        // ignore parse errors
      }
      throw new Error(msg);
    }
    return (await res.json()) as {
      data_url: string;
      model: string;
      revised_prompt?: string;
    };
  },
};
