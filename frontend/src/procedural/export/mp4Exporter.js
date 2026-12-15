import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { validateAndPatchStoryboard } from '../director/validateStoryboard.js';
import { renderMixedSceneAudio } from '../engine/audioMixer.js';
import { resolveStoryboardSfx } from '../engine/sfxResolver.js';
import { getStageMetrics, preloadHybridSceneAssets, renderAt } from '../engine/timeline.js';
import { getBiomeSetSpec, loadModelManifest, preloadSetModels } from '../engine/setBuilder.js';
import { clampNumber, syncShotLocksAndHashes } from '../state/sceneState.js';

const AVC_CANDIDATES = ['avc1.4d002a', 'avc1.42001f', 'avc1.640028', 'avc1.42E01E'];
const LOCKED_SHOT_EXPORT_CACHE = new Map();
const MAX_LOCKED_SHOT_CACHE = 48;

export function clearLockedShotExportCache() {
  LOCKED_SHOT_EXPORT_CACHE.clear();
}

export function getLockedShotCacheSize() {
  return LOCKED_SHOT_EXPORT_CACHE.size;
}

function buildShotFrameRanges(state, totalFrames, fps) {
  const rawShots = Array.isArray(state?.sceneShots) ? state.sceneShots : [];
  if (rawShots.length === 0) {
    return [{ startFrame: 0, endFrame: totalFrames, locked: false, shotId: '', configHash: '', scene: 1 }];
  }
  const synced = syncShotLocksAndHashes(rawShots, state);
  const ranges = [];
  let cursor = 0;
  for (let i = 0; i < synced.length; i++) {
    const sh = synced[i];
    const isLast = i === synced.length - 1;
    const rawEnd = isLast ? totalFrames : Math.min(totalFrames, Math.max(cursor + 1, Math.round(Number(sh.end || 0) * fps)));
    if (rawEnd > cursor) {
      ranges.push({
        startFrame: cursor,
        endFrame: rawEnd,
        locked: Boolean(sh.locked),
        shotId: sh.shotId || `shot_${sh.scene || i + 1}_${i}`,
        configHash: sh.configHash || '',
        scene: Number(sh.scene || i + 1),
      });
      cursor = rawEnd;
    }
  }
  if (cursor < totalFrames && ranges.length > 0) {
    ranges[ranges.length - 1].endFrame = totalFrames;
  }
  return ranges.length > 0
    ? ranges
    : [{ startFrame: 0, endFrame: totalFrames, locked: false, shotId: '', configHash: '', scene: 1 }];
}

/**
 * Analyzes a sequence of 32x56 downsampled luma frames for black, white, and frozen runs.
 * Frozen threshold scales with fps: >= 12 frames at 30fps (e.g. 24 at 60fps).
 */
export function analyzeExportFrameLumaSeq(frames = [], fps = 30) {
  const blackTimestamps = [];
  const whiteTimestamps = [];
  const frozenRanges = [];
  const safeFps = Math.max(1, Number(fps) || 30);
  const frozenThreshold = Math.max(4, Math.round(12 * (safeFps / 30)));

  let prevLuma = null;
  let frozenRun = 0;
  let frozenStartT = 0;
  let lastT = 0;

  for (let i = 0; i < frames.length; i++) {
    const fr = frames[i];
    const luma = fr?.luma;
    const t = Number((Number(fr?.t) || 0).toFixed(2));
    if (!luma || !luma.length) continue;

    let sum = 0;
    let diffSum = 0;
    for (let k = 0; k < luma.length; k++) {
      const v = Number(luma[k]) || 0;
      sum += v;
      if (prevLuma) diffSum += Math.abs(v - (Number(prevLuma[k]) || 0));
    }
    const mean = sum / luma.length;
    if (mean < 0.03) blackTimestamps.push(t);
    else if (mean > 0.97) whiteTimestamps.push(t);

    if (prevLuma) {
      const meanDiff = diffSum / luma.length;
      if (meanDiff < 0.002) {
        if (frozenRun === 0) frozenStartT = lastT;
        frozenRun += 1;
      } else {
        if (frozenRun + 1 >= frozenThreshold) {
          frozenRanges.push({ start: frozenStartT, end: lastT, frames: frozenRun + 1 });
        }
        frozenRun = 0;
      }
    }
    prevLuma = luma;
    lastT = t;
  }
  if (frozenRun + 1 >= frozenThreshold) {
    frozenRanges.push({ start: frozenStartT, end: lastT, frames: frozenRun + 1 });
  }
  return { blackTimestamps, whiteTimestamps, frozenRanges };
}

/**
 * Computes peak dBFS and RMS dBFS for a mixed AudioBuffer, flagging peak > -1 dBFS.
 */
export function analyzeMixedAudioLevels(audioBuffer) {
  if (!audioBuffer || typeof audioBuffer.getChannelData !== 'function') {
    return { peakDbfs: null, rmsDbfs: null, peakClipping: false };
  }
  const chCount = Math.max(1, Number(audioBuffer.numberOfChannels) || 1);
  let peak = 0;
  let sumSq = 0;
  let totalSamples = 0;
  for (let ch = 0; ch < chCount; ch++) {
    const data = audioBuffer.getChannelData(ch);
    if (!data) continue;
    for (let i = 0; i < data.length; i++) {
      const a = Math.abs(data[i]);
      if (a > peak) peak = a;
      sumSq += data[i] * data[i];
      totalSamples += 1;
    }
  }
  const rms = totalSamples > 0 ? Math.sqrt(sumSq / totalSamples) : 0;
  const peakDbfs = peak > 1e-6 ? Number((20 * Math.log10(peak)).toFixed(2)) : -120;
  const rmsDbfs = rms > 1e-6 ? Number((20 * Math.log10(rms)).toFixed(2)) : -120;
  return {
    peakDbfs,
    rmsDbfs,
    peakClipping: peakDbfs > -1,
  };
}

function buildQaReport(lumaSeq, mixedAudioBuffer, fps) {
  const frameQa = analyzeExportFrameLumaSeq(lumaSeq, fps);
  const audioQa = analyzeMixedAudioLevels(mixedAudioBuffer);
  const warnings = [];
  if (frameQa.blackTimestamps.length > 0) {
    warnings.push(`Black frame(s) (<0.03 luma) at ${frameQa.blackTimestamps.slice(0, 5).map((t) => `${t}s`).join(', ')}`);
  }
  if (frameQa.whiteTimestamps.length > 0) {
    warnings.push(`White frame(s) (>0.97 luma) at ${frameQa.whiteTimestamps.slice(0, 5).map((t) => `${t}s`).join(', ')}`);
  }
  for (const fr of frameQa.frozenRanges.slice(0, 4)) {
    warnings.push(`Frozen run (${fr.frames}f) from ${fr.start}s–${fr.end}s`);
  }
  if (audioQa.peakClipping) {
    warnings.push(`Audio peak ${audioQa.peakDbfs} dBFS (> -1 dBFS ceiling)`);
  }
  return {
    passed: warnings.length === 0,
    fps,
    ...audioQa,
    ...frameQa,
    warnings,
  };
}

export async function checkWebCodecsSupport(width, height, fps = 30) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return {
      supported: false,
      codec: null,
      reason:
        'WebCodecs VideoEncoder is unavailable in this browser. Open Studio in Chrome or Edge on localhost/HTTPS (or use the Python GPU Render Queue).',
    };
  }

  for (const codec of AVC_CANDIDATES) {
    try {
      const res = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate: Math.max(width, height) >= 1080 ? 10_000_000 : 8_000_000,
        framerate: fps,
      });
      if (res.supported) {
        return { supported: true, codec, reason: '' };
      }
    } catch {
      // Try next profile
    }
  }

  return {
    supported: false,
    codec: null,
    reason: `No supported H.264 (AVC) VideoEncoder profile found for ${width}x${height} @ ${fps}fps.`,
  };
}

async function checkAacSupport(sampleRate, numberOfChannels) {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return false;
  }
  try {
    const res = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      sampleRate,
      numberOfChannels,
      bitrate: 192_000,
    });
    return Boolean(res.supported);
  } catch {
    return false;
  }
}

async function encodeAudioBuffer(audioEncoder, audioBuffer, maxDurationSec, signal) {
  const sampleRate = audioBuffer.sampleRate;
  const numChannels = Math.min(2, Math.max(1, audioBuffer.numberOfChannels));
  const maxFrames = Math.floor(maxDurationSec * sampleRate);
  const totalFrames = Math.min(audioBuffer.length, maxFrames);
  const chunkFrames = 1024;

  const channelArrays = [];
  for (let c = 0; c < numChannels; c++) {
    channelArrays.push(audioBuffer.getChannelData(c));
  }

  for (let offset = 0; offset < totalFrames; offset += chunkFrames) {
    if (signal?.aborted) {
      throw new DOMException('Export cancelled by user.', 'AbortError');
    }
    const frames = Math.min(chunkFrames, totalFrames - offset);
    const planar = new Float32Array(frames * numChannels);
    for (let c = 0; c < numChannels; c++) {
      planar.set(channelArrays[c].subarray(offset, offset + frames), c * frames);
    }

    const audioData = new AudioData({
      format: 'f32-planar',
      sampleRate,
      numberOfFrames: frames,
      numberOfChannels: numChannels,
      timestamp: Math.round((offset / sampleRate) * 1_000_000),
      data: planar,
    });
    try {
      audioEncoder.encode(audioData);
    } finally {
      audioData.close();
    }
  }
}

/**
 * Deterministically renders frames 0..totalFrames via `renderAt(t, false)` on an isolated
 * offscreen canvas, encodes with WebCodecs VideoEncoder (+ optional TTS AudioEncoder),
 * and returns a downloadable Blob + metadata.
 */
export async function exportProceduralMp4({
  state: rawInputState,
  ttsAudioBuffer = null,
  ttsSegments = null,
  preMixedAudioBuffer = null,
  assetCatalog = null,
  onProgress = null,
  signal = null,
}) {
  const linted = validateAndPatchStoryboard(rawInputState || {}, { strictWordPacing: true });
  const state = /** @type {any} */ (linted.state);
  const rawFps = state.fps === 24 || state.fps === 60 ? state.fps : 30;
  const duration = clampNumber(state.duration, 4.0, 300.0, 12.0);
  // Cap 60fps -> 30fps for >2 minute films to keep WebCodecs browser memory safe
  const fps = duration > 120 && rawFps === 60 ? 30 : rawFps;
  const totalFrames = Math.max(1, Math.round(duration * fps));

  const metrics = getStageMetrics(state.orientation);
  // Ensure even dimensions for H.264 yuv420p encoding
  const width = metrics.width % 2 === 0 ? metrics.width : metrics.width - 1;
  const height = metrics.height % 2 === 0 ? metrics.height : metrics.height - 1;

  const support = await checkWebCodecsSupport(width, height, fps);
  if (!support.supported || !support.codec) {
    throw new Error(support.reason);
  }

  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  const offCtx = offscreen.getContext('2d', { alpha: false });
  if (!offCtx) {
    throw new Error('Could not acquire 2D context for MP4 export canvas.');
  }

  onProgress?.({
    frame: 0,
    totalFrames,
    pct: 2,
    width,
    height,
    stage: 'Preparing Lit 3D Cutout layers & audio...',
  });
  const setSpecsToPreload = [
    state.setSpec || getBiomeSetSpec(state.sceneTheme || state.biome || 'western', state.mood || 'day'),
    ...(Array.isArray(state.sceneShots) ? state.sceneShots.map((s) => s?.setSpec).filter(Boolean) : []),
  ];
  await Promise.race([
    Promise.all([
      preloadHybridSceneAssets(state),
      loadModelManifest().then(() => preloadSetModels(setSpecsToPreload)),
    ]),
    new Promise((resolve) => setTimeout(resolve, 6000)),
  ]);

  let mixedAudioBuffer = preMixedAudioBuffer || ttsAudioBuffer;
  const hasSegs = Array.isArray(ttsSegments) && ttsSegments.length > 0;
  if (!preMixedAudioBuffer && (state.musicEnabled || ttsAudioBuffer || hasSegs)) {
    try {
      const sfxBundle = await Promise.race([
        resolveStoryboardSfx(state, { musicMood: state.musicStyle || state.mood }),
        new Promise((resolve) =>
          setTimeout(
            () => resolve({ cues: [], resolvedBuffers: new Map(), musicTrackBuffer: null }),
            7000
          )
        ),
      ]);
      mixedAudioBuffer = await Promise.race([
        renderMixedSceneAudio({
          duration,
          mood: state.mood,
          sceneTheme: state.sceneTheme,
          storyLayout: state.storyLayout,
          metaphorTheme: state.metaphorTheme,
          musicStyle: state.musicStyle,
          includeMusic: Boolean(state.musicEnabled),
          includeSfx: true,
          ttsAudioBuffer,
          ttsSegments,
          voiceCues: state.voiceCues || [],
          sfxCues: sfxBundle?.cues || state.sfxCues || [],
          resolvedSfxBuffers: sfxBundle?.resolvedBuffers || null,
          musicTrackBuffer: sfxBundle?.musicTrackBuffer || null,
          sceneShots: state.sceneShots || [],
          speechBubbles: state.speechBubbles || [],
          timelapseCounter: state.timelapseCounter || null,
          enabledAssetIds: state.enabledAssetIds || [],
        }),
        new Promise((resolve) => setTimeout(() => resolve(ttsAudioBuffer), 10000)),
      ]);
    } catch {
      mixedAudioBuffer = ttsAudioBuffer;
    }
  }

  let includeAudio = false;
  let audioSampleRate = 48000;
  let audioChannels = 1;
  if (mixedAudioBuffer && typeof mixedAudioBuffer.getChannelData === 'function') {
    audioSampleRate = mixedAudioBuffer.sampleRate || 48000;
    audioChannels = Math.min(2, Math.max(1, mixedAudioBuffer.numberOfChannels || 1));
    includeAudio = await checkAacSupport(audioSampleRate, audioChannels);
  }

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
    video: {
      codec: 'avc',
      width,
      height,
    },
    ...(includeAudio
      ? {
          audio: {
            codec: 'aac',
            numberOfChannels: audioChannels,
            sampleRate: audioSampleRate,
          },
        }
      : {}),
  });

  let codecError = null;
  let capturedShotChunks = null;
  let capturedShotMeta = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (capturedShotChunks) {
        const buf = new Uint8Array(chunk.byteLength);
        chunk.copyTo(buf);
        capturedShotChunks.push({
          type: chunk.type,
          relTimestampUs: chunk.timestamp,
          duration: chunk.duration,
          data: buf,
        });
        if (!capturedShotMeta && meta) {
          capturedShotMeta = meta;
        }
      }
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      codecError = err;
    },
  });

  let audioEncoder = null;
  if (includeAudio) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        codecError = err;
      },
    });
  }

  try {
    let hwAccel = 'no-preference';
    try {
      const hwCheck = await VideoEncoder.isConfigSupported({
        codec: support.codec,
        width,
        height,
        bitrate: Math.max(width, height) >= 1080 ? 10_000_000 : 8_000_000,
        framerate: fps,
        hardwareAcceleration: 'prefer-hardware',
      });
      if (hwCheck.supported) hwAccel = 'prefer-hardware';
    } catch {
      hwAccel = 'no-preference';
    }
    videoEncoder.configure({
      codec: support.codec,
      width,
      height,
      bitrate: Math.max(width, height) >= 1080 ? 10_000_000 : 8_000_000,
      framerate: fps,
      hardwareAcceleration: hwAccel,
    });

    if (audioEncoder && mixedAudioBuffer) {
      audioEncoder.configure({
        codec: 'mp4a.40.2',
        sampleRate: audioSampleRate,
        numberOfChannels: audioChannels,
        bitrate: 192_000,
      });
    }

    const frameDurationUs = Math.round(1_000_000 / fps);
    const shotRanges = buildShotFrameRanges(state, totalFrames, fps);
    let reusedLockedShots = 0;
    let renderedShots = 0;
    const qaLumaFrames = [];
    const qaCanvas =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(32, 56)
        : typeof document !== 'undefined'
        ? Object.assign(document.createElement('canvas'), { width: 32, height: 56 })
        : null;
    const qaCtx = qaCanvas ? qaCanvas.getContext('2d', { willReadFrequently: true }) : null;

    for (const range of shotRanges) {
      const frameCount = range.endFrame - range.startFrame;
      if (frameCount <= 0) continue;
      const cacheKey =
        range.locked && range.shotId && range.configHash
          ? `${support.codec}|${width}x${height}|${fps}|${range.shotId}|${range.configHash}|${frameCount}`
          : '';
      const cachedEntry = cacheKey ? LOCKED_SHOT_EXPORT_CACHE.get(cacheKey) : null;

      if (cachedEntry && Array.isArray(cachedEntry.chunks) && cachedEntry.chunks.length > 0 && typeof EncodedVideoChunk !== 'undefined') {
        const baseOffsetUs = range.startFrame * frameDurationUs;
        cachedEntry.chunks.forEach((c, cIdx) => {
          const restored = new EncodedVideoChunk({
            type: c.type,
            timestamp: baseOffsetUs + c.relTimestampUs,
            duration: c.duration ?? frameDurationUs,
            data: c.data,
          });
          muxer.addVideoChunk(restored, cIdx === 0 ? cachedEntry.meta : undefined);
        });
        reusedLockedShots += 1;
        onProgress?.({
          frame: range.endFrame,
          totalFrames,
          pct: Math.round((range.endFrame / totalFrames) * (includeAudio ? 90 : 96)),
          width,
          height,
          stage: `Reused locked Scene ${range.scene} (${frameCount} cached frames)`,
        });
        continue;
      }

      const shouldCaptureForCache = Boolean(cacheKey);
      if (shouldCaptureForCache) {
        capturedShotChunks = [];
        capturedShotMeta = null;
      }

      const baseTimestampUs = range.startFrame * frameDurationUs;
      for (let frame = range.startFrame; frame < range.endFrame; frame++) {
        if (signal?.aborted) {
          throw new DOMException('Export cancelled by user.', 'AbortError');
        }
        if (codecError) throw codecError;

        const t = frame / fps;
        renderAt(offCtx, width, height, t, state, false, null, assetCatalog);

        if (qaCtx && qaCanvas) {
          qaCtx.drawImage(offscreen, 0, 0, 32, 56);
          const img = qaCtx.getImageData(0, 0, 32, 56).data;
          const luma = new Float32Array(32 * 56);
          for (let px = 0, pIdx = 0; px < luma.length; px++, pIdx += 4) {
            luma[px] = (0.2126 * img[pIdx] + 0.7152 * img[pIdx + 1] + 0.0722 * img[pIdx + 2]) / 255;
          }
          qaLumaFrames.push({ t, luma });
        }

        const videoFrame = new VideoFrame(offscreen, {
          timestamp: frame * frameDurationUs,
          duration: frameDurationUs,
        });

        try {
          videoEncoder.encode(videoFrame, {
            keyFrame: frame === range.startFrame || (frame - range.startFrame) % fps === 0,
          });
        } finally {
          videoFrame.close();
        }

        while (videoEncoder.encodeQueueSize > 24) {
          if (signal?.aborted) {
            throw new DOMException('Export cancelled by user.', 'AbortError');
          }
          await new Promise((resolve) => setTimeout(resolve, 6));
        }

        if (onProgress && (frame === totalFrames - 1 || frame % Math.max(1, Math.floor(fps / 4)) === 0)) {
          onProgress({
            frame: frame + 1,
            totalFrames,
            pct: Math.round(((frame + 1) / totalFrames) * (includeAudio ? 90 : 96)),
            width,
            height,
            stage: `Rendering Scene ${range.scene} · frame ${frame + 1} / ${totalFrames}`,
          });
        }

        if (frame % 24 === 0) {
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }

      if (shouldCaptureForCache) {
        await videoEncoder.flush();
        if (capturedShotChunks && capturedShotChunks.length > 0) {
          if (LOCKED_SHOT_EXPORT_CACHE.size >= MAX_LOCKED_SHOT_CACHE) {
            const oldestKey = LOCKED_SHOT_EXPORT_CACHE.keys().next().value;
            if (oldestKey) LOCKED_SHOT_EXPORT_CACHE.delete(oldestKey);
          }
          LOCKED_SHOT_EXPORT_CACHE.set(cacheKey, {
            meta: capturedShotMeta || undefined,
            chunks: capturedShotChunks.map((c) => ({
              type: c.type,
              relTimestampUs: Math.max(0, c.relTimestampUs - baseTimestampUs),
              duration: c.duration,
              data: c.data,
            })),
          });
        }
        capturedShotChunks = null;
        capturedShotMeta = null;
      }
      renderedShots += 1;
    }

    if (audioEncoder && mixedAudioBuffer) {
      if (onProgress) {
        onProgress({
          frame: totalFrames,
          totalFrames,
          pct: 94,
          width,
          height,
          stage: 'Muxing music, SFX & voiceover audio...',
        });
      }
      await encodeAudioBuffer(audioEncoder, mixedAudioBuffer, duration, signal);
      await audioEncoder.flush();
    }

    if (onProgress) {
      onProgress({
        frame: totalFrames,
        totalFrames,
        pct: 98,
        width,
        height,
        stage: 'Finalizing MP4 container...',
      });
    }

    await videoEncoder.flush();
    if (codecError) throw codecError;
    muxer.finalize();

    const blob = new Blob([muxer.target.buffer], { type: 'video/mp4' });
    const filename = `microtales-studio-${state.mood}-${state.orientation.replace(':', 'x')}.mp4`;
    const qaReport = buildQaReport(qaLumaFrames, mixedAudioBuffer, fps);

    return {
      blob,
      filename,
      width,
      height,
      totalFrames,
      fps,
      hasAudio: includeAudio,
      reusedLockedShots,
      renderedShots,
      qaReport,
    };
  } finally {
    try {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
    } catch {
      // ignore close errors
    }
    try {
      if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
    } catch {
      // ignore close errors
    }
  }
}
