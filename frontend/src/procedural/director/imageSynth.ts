import { api } from '../../api';
import { drawEnvironmentBackdrop } from '../engine/environment.js';
import { getStageMetrics } from '../engine/timeline.js';
import { getMoodPreset } from '../state/moods.js';
import type { ProceduralSceneState } from '../state/sceneState.js';

export interface SynthesizeFrameOptions {
  prompt: string;
  sceneState: ProceduralSceneState;
  referenceImageDataUrl?: string;
  openAiKey?: string;
  openAiModel?: 'gpt-image-1' | 'dall-e-3';
}

export async function renderLocalAtmosphericBackdropDataUrl(
  prompt: string,
  sceneState: ProceduralSceneState,
  referenceImageDataUrl?: string
): Promise<string> {
  const orientation = sceneState.orientation || '9:16';
  const metrics = getStageMetrics(orientation);
  const canvas = document.createElement('canvas');
  canvas.width = metrics.width;
  canvas.height = metrics.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const low = prompt.toLowerCase();
  const mood = /\b(horror|dark|night|monster|shadow|scary)\b/.test(low)
    ? 'horror'
    : /\b(fantasy|magic|crystal|dragon|spirit|cyber|cosmic)\b/.test(low)
    ? 'fantasy'
    : sceneState.mood || 'forest_calm';
  const theme = /\b(space|star|cosmos|planet|galaxy|void)\b/.test(low)
    ? 'cosmic'
    : /\b(city|neon|cyber|futuristic|sci-fi)\b/.test(low)
    ? 'cyber'
    : /\b(arena|stadium|colosseum|ring)\b/.test(low)
    ? 'arena'
    : sceneState.sceneTheme || 'forest';

  const palette = getMoodPreset(mood);
  drawEnvironmentBackdrop(ctx, metrics, 2.4, 32, palette, mood, theme);

  // If a reference image was supplied locally, softly blend its color mood & atmospheric light
  if (referenceImageDataUrl) {
    try {
      const refImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Failed to load reference image'));
        img.src = referenceImageDataUrl;
      });
      const coverScale = Math.max(
        metrics.width / (refImg.naturalWidth || metrics.width),
        metrics.height / (refImg.naturalHeight || metrics.height)
      );
      const dw = refImg.naturalWidth * coverScale;
      const dh = refImg.naturalHeight * coverScale;
      ctx.save();
      ctx.globalAlpha = 0.78;
      ctx.drawImage(refImg, (metrics.width - dw) * 0.5, (metrics.height - dh) * 0.5, dw, dh);
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = palette.skyBot || '#1c2541';
      ctx.fillRect(0, 0, metrics.width, metrics.height);
      ctx.restore();
    } catch {
      // Keep clean procedural backdrop if image fails decode
    }
  }

  return canvas.toDataURL('image/png');
}

export async function generateRefinedBackdrop(
  opts: SynthesizeFrameOptions
): Promise<{ dataUrl: string; provider: 'openai' | 'procedural'; model: string }> {
  const key = (opts.openAiKey || '').trim();
  const model = opts.openAiModel || 'gpt-image-1';
  const prompt =
    opts.prompt.trim() ||
    `${opts.sceneState.storyTitle || 'Cinematic atmospheric environment'} — moody volumetric lighting, detailed scenery, ${opts.sceneState.mood} atmosphere`;

  if (key) {
    const size = opts.sceneState.orientation === '16:9' ? '1536x1024' : '1024x1536';
    const res = await api.generateImage({
      prompt,
      apiKey: key,
      model,
      size: model === 'dall-e-3' ? (opts.sceneState.orientation === '16:9' ? '1792x1024' : '1024x1792') : size,
      referenceImageDataUrl: opts.referenceImageDataUrl,
    });
    return { dataUrl: res.data_url, provider: 'openai', model: res.model };
  }

  const localUrl = await renderLocalAtmosphericBackdropDataUrl(
    prompt,
    opts.sceneState,
    opts.referenceImageDataUrl
  );
  return { dataUrl: localUrl, provider: 'procedural', model: 'Studio Procedural Synth' };
}
