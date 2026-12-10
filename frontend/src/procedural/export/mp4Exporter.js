import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { renderMixedSceneAudio } from '../engine/audioMixer.js';
import { getStageMetrics, preloadHybridSceneAssets, renderAt } from '../engine/timeline.js';
import { clampNumber } from '../state/sceneState.js';

const AVC_CANDIDATES = ['avc1.4d002a', 'avc1.42001f', 'avc1.640028', 'avc1.42E01E'];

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
  state,
  ttsAudioBuffer = null,
  assetCatalog = null,
  onProgress = null,
  signal = null,
}) {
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
    stage: 'Decoding 2.5D image layers & depth maps...',
  });
  await Promise.race([
    preloadHybridSceneAssets(state),
    new Promise((resolve) => setTimeout(resolve, 4000)),
  ]);

  let mixedAudioBuffer = ttsAudioBuffer;
  if (state.musicEnabled || ttsAudioBuffer) {
    try {
      mixedAudioBuffer = await Promise.race([
        renderMixedSceneAudio({
          duration,
          mood: state.mood,
          storyLayout: state.storyLayout,
          metaphorTheme: state.metaphorTheme,
          musicStyle: state.musicStyle,
          includeMusic: Boolean(state.musicEnabled),
          includeSfx: true,
          ttsAudioBuffer,
          sceneShots: state.sceneShots || [],
          speechBubbles: state.speechBubbles || [],
          timelapseCounter: state.timelapseCounter || null,
        }),
        new Promise((resolve) => setTimeout(() => resolve(ttsAudioBuffer), 8000)),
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
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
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

    for (let frame = 0; frame < totalFrames; frame++) {
      if (signal?.aborted) {
        throw new DOMException('Export cancelled by user.', 'AbortError');
      }
      if (codecError) throw codecError;

      const t = frame / fps;
      renderAt(offCtx, width, height, t, state, false, null, assetCatalog);

      const videoFrame = new VideoFrame(offscreen, {
        timestamp: frame * frameDurationUs,
        duration: frameDurationUs,
      });

      try {
        videoEncoder.encode(videoFrame, { keyFrame: frame % fps === 0 });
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
          stage: `Encoding frame ${frame + 1} / ${totalFrames}`,
        });
      }

      if (frame % 24 === 0) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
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

    return {
      blob,
      filename,
      width,
      height,
      totalFrames,
      fps,
      hasAudio: includeAudio,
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
