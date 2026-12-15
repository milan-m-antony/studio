import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Film,
  FolderX,
  Loader2,
  SlidersHorizontal,
  Trash2,
  Youtube,
} from 'lucide-react';
import { type ExportedVideoRecord } from '../utils/exportedGallery';
import { HoldButton } from './HoldButton';
import { WarmTooltip } from './WarmTooltip';

interface Props {
  videos: ExportedVideoRecord[];
  onEditVideo: (video: ExportedVideoRecord) => void;
  onRenderOrientation?: (
    video: ExportedVideoRecord,
    orientation: '9:16' | '16:9'
  ) => Promise<void>;
  onDeleteVideo: (id: string) => Promise<void>;
  onClearFolder: () => Promise<void>;
  onBackToStage: () => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fmtYtTimestamp(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function buildYouTubeMetadata(v: ExportedVideoRecord): {
  title: string;
  description: string;
  hashtags: string;
} {
  const baseTitle = (
    v.sceneState?.storyTitle ||
    v.title ||
    v.filename.replace(/\.mp4$/i, '')
  )
    .replace(/[_-]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  const isShort = v.orientation === '9:16' && v.duration <= 61;

  const captions = Array.isArray(v.sceneState?.captions)
    ? v.sceneState!.captions.map((c) => String(c?.text || '').trim()).filter(Boolean)
    : [];
  const shots = Array.isArray(v.sceneState?.sceneShots) ? v.sceneState!.sceneShots : [];
  const hookLine =
    captions[0] ||
    String(shots[0]?.captionText || shots[0]?.visualCue || '').trim() ||
    `Wait until the final scene of ${baseTitle}...`;

  const cleanTitleCore = baseTitle.replace(/#shorts/gi, '').trim();
  const ytTitle = isShort
    ? `${cleanTitleCore} | Lit 3D Cutout #Shorts`.slice(0, 100)
    : `${cleanTitleCore} — Lit 3D Cutout Short Film`.slice(0, 100);

  const storySummary =
    captions.length > 0
      ? captions.slice(0, 3).join(' ')
      : shots
          .slice(0, 3)
          .map((s) => String(s?.captionText || s?.visualCue || '').trim())
          .filter(Boolean)
          .join(' ');

  const moodTagMap: Record<string, string[]> = {
    forest_calm: ['#Forest', '#Atmospheric', '#CalmVibes'],
    horror: ['#Horror', '#DarkStory', '#Suspense'],
    fantasy: ['#Fantasy', '#Lore', '#Magic'],
    candlelit_room: ['#Cozy', '#Storytime', '#Cinematic'],
    rainy_streetlamp: ['#Noir', '#RainyNight', '#Moody'],
    sunset_isolation: ['#Emotional', '#Motivation', '#LifeLessons'],
  };
  const themeTagMap: Record<string, string[]> = {
    forest: ['#Nature', '#Adventure'],
    western: ['#Western', '#Cowboy', '#Gunslinger'],
    city: ['#City', '#Hero', '#Action'],
    arena: ['#Action', '#Battle'],
    cyber: ['#Cyberpunk', '#SciFi'],
    cosmic: ['#Space', '#SciFi'],
    workshop: ['#Craft', '#HardWork'],
    market: ['#Worldbuilding'],
    mountain: ['#Journey', '#Mindset'],
  };

  const titleWords = cleanTitleCore
    .split(/[^a-zA-Z0-9]+/)
    .filter((w) => w.length >= 4)
    .slice(0, 4)
    .map((w) => `#${w.charAt(0).toUpperCase() + w.slice(1)}`);

  const tagSet = new Set<string>([
    ...(isShort ? ['#Shorts', '#YouTubeShorts'] : ['#ShortFilm']),
    '#Lit3DCutout',
    '#AnimatedShort',
    '#Storytelling',
    ...(moodTagMap[v.mood] || []),
    ...(themeTagMap[v.sceneState?.sceneTheme || ''] || []),
    ...titleWords,
  ]);
  const hashtags = Array.from(tagSet).slice(0, 14).join(' ');

  const chapters =
    shots.length >= 2
      ? shots
          .slice(0, 8)
          .map((s) => `${fmtYtTimestamp(s.start)} ${String(s.action || `Scene ${s.scene}`).replace(/_/g, ' ')}`)
          .join('\n')
      : '';

  const descParts = [
    `${hookLine}\n\n${storySummary || `Watch "${cleanTitleCore}" — a ${Math.round(v.duration)}s animated Lit 3D Cutout story.`}`,
    chapters ? `Scene Timeline:\n${chapters}` : '',
    'Subscribe for daily stylized Lit 3D Cutout Shorts & visual stories!',
    hashtags,
  ].filter(Boolean);

  return {
    title: ytTitle,
    description: descParts.join('\n\n'),
    hashtags,
  };
}

export function VideoGalleryView({
  videos,
  onEditVideo,
  onRenderOrientation,
  onDeleteVideo,
  onClearFolder,
  onBackToStage,
}: Props) {
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [renderingId, setRenderingId] = useState<string | null>(null);
  const [downloadOri, setDownloadOri] = useState<Record<string, '9:16' | '16:9'>>({});
  const [ytOpenMap, setYtOpenMap] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string>('');
  const [videoUrls, setVideoUrls] = useState<Map<string, string>>(() => new Map());

  const handleCopyText = (key: string, text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? '' : prev));
    }, 1800);
  };

  useEffect(() => {
    const nextMap = new Map<string, string>();
    for (const v of videos) {
      const sourceBlob =
        v.bytes && v.bytes.byteLength > 0
          ? new Blob([v.bytes], { type: 'video/mp4' })
          : v.blob instanceof Blob && v.blob.size > 0
          ? v.blob.type === 'video/mp4'
            ? v.blob
            : new Blob([v.blob], { type: 'video/mp4' })
          : null;
      if (sourceBlob) {
        nextMap.set(v.id, URL.createObjectURL(sourceBlob));
      }
    }
    setVideoUrls(nextMap);

    return () => {
      for (const url of nextMap.values()) {
        URL.revokeObjectURL(url);
      }
    };
  }, [videos]);

  const totalBytes = videos.reduce((acc, v) => acc + (v.sizeBytes || 0), 0);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 overflow-y-auto pr-1 pb-4">
      {/* Gallery Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-zinc-200/80 dark:border-white/10 bg-white/85 dark:bg-[#161923]/90 px-5 py-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#F5CE4E]/15 text-amber-600 dark:text-[#F5CE4E]">
            <Film className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Exported Videos Gallery ({videos.length})
            </h2>
            <p className="text-[11px] text-zinc-500">
              Local `.MP4` exports folder &bull; {formatBytes(totalBytes)} total
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBackToStage}
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0D0F16] px-3.5 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Stage</span>
          </button>

          {videos.length > 0 && (
            <WarmTooltip content="Press and hold to delete the entire exported videos folder" side="bottom">
              <HoldButton
                onConfirm={onClearFolder}
                holdMs={850}
                label="Hold to Delete Folder"
                className="rounded-full"
              />
            </WarmTooltip>
          )}
        </div>
      </div>

      {/* Video Grid or Empty State */}
      {videos.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-zinc-300 dark:border-white/15 bg-white/60 dark:bg-[#141722]/60 py-16 px-6 text-center space-y-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-200/70 dark:bg-white/10 text-zinc-500">
            <FolderX className="h-6 w-6" />
          </div>
          <div className="text-sm font-bold text-zinc-800 dark:text-zinc-100">
            No exported videos in Gallery
          </div>
          <p className="max-w-sm text-xs text-zinc-500">
            Slide to export an `.MP4` from the Stage (or auto-export from Story Studio) and your rendered videos will appear here.
          </p>
          <button
            type="button"
            onClick={onBackToStage}
            className="rounded-full bg-[#F5CE4E] px-4 py-2 text-xs font-bold text-[#11131A] hover:brightness-95"
          >
            Go to Stage
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {videos.map((v) => {
            const url = videoUrls.get(v.id) || '';
            const isBusy = deletingId === v.id;
            return (
              <div
                key={v.id}
                className="flex flex-col rounded-3xl border border-zinc-200/80 dark:border-white/10 bg-white/85 dark:bg-[#161923]/90 overflow-hidden shadow-sm"
              >
                <div className="relative bg-black aspect-video flex items-center justify-center overflow-hidden">
                  {url ? (
                    <video
                      key={url}
                      src={url}
                      controls
                      playsInline
                      preload="auto"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="text-[11px] font-mono text-zinc-400">
                      Loading video stream...
                    </div>
                  )}
                </div>

                <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                        {v.title || v.filename}
                      </h3>
                      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-600 dark:text-[#F5CE4E] shrink-0">
                        {v.orientation}
                      </span>
                    </div>
                    <div className="text-[10.5px] font-mono text-zinc-500">
                      {v.mood} &bull; {v.duration.toFixed(1)}s &bull; {v.fps || v.sceneState?.fps || 30} FPS &bull; {formatBytes(v.sizeBytes)}
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      {new Date(v.createdAt).toLocaleString()}
                    </div>
                    {v.qaReport && (
                      <div
                        className={`mt-1 rounded-lg border px-2 py-1 text-[9.5px] font-mono ${
                          v.qaReport.passed
                            ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-amber-400/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                        }`}
                      >
                        <span>
                          QA {v.qaReport.passed ? 'OK' : 'Flagged'}
                          {v.qaReport.peakDbfs !== null
                            ? ` · Peak ${v.qaReport.peakDbfs} dBFS · RMS ${v.qaReport.rmsDbfs} dBFS`
                            : ''}
                        </span>
                        {v.qaReport.warnings.length > 0 && (
                          <div className="mt-0.5 leading-snug">
                            {v.qaReport.warnings.join(' | ')}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Download Format Selector: 9:16 Portrait or 16:9 Landscape */}
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200/70 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0D0F16] px-2.5 py-1">
                    <span className="text-[10px] font-bold text-zinc-500">Format</span>
                    <div className="inline-flex items-center rounded-full border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#161923] p-0.5 text-[10px] font-bold">
                      {(['9:16', '16:9'] as const).map((ori) => {
                        const selOri = downloadOri[v.id] ?? v.orientation;
                        return (
                          <button
                            key={ori}
                            type="button"
                            onClick={() =>
                              setDownloadOri((prev) => ({ ...prev, [v.id]: ori }))
                            }
                            className={`rounded-full px-2 py-0.5 transition-colors ${
                              selOri === ori
                                ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                                : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                            }`}
                          >
                            {ori === '9:16' ? 'Portrait 9:16' : 'Landscape 16:9'}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* YouTube Title, Description & Hashtags (Gallery-only) */}
                  {(() => {
                    const yt = buildYouTubeMetadata(v);
                    const isOpen = Boolean(ytOpenMap[v.id]);
                    return (
                      <div className="rounded-2xl border border-zinc-200/70 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0D0F16] overflow-hidden">
                        <button
                          type="button"
                          onClick={() =>
                            setYtOpenMap((prev) => ({ ...prev, [v.id]: !prev[v.id] }))
                          }
                          className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-[10.5px] font-bold text-zinc-700 dark:text-zinc-200 hover:text-red-500 dark:hover:text-[#F5CE4E]"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Youtube className="h-3.5 w-3.5 text-red-500" />
                            <span>YouTube Title, Description &amp; Hashtags</span>
                          </span>
                          {isOpen ? (
                            <ChevronUp className="h-3.5 w-3.5 opacity-70" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                          )}
                        </button>

                        {isOpen && (
                          <div className="border-t border-zinc-200/70 dark:border-white/10 p-2.5 space-y-2 text-[10.5px]">
                            <div className="space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="font-bold uppercase tracking-wider text-[9.5px] text-zinc-500">Title</span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyText(`${v.id}:title`, yt.title)}
                                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600 dark:text-[#F5CE4E]"
                                >
                                  {copiedKey === `${v.id}:title` ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                                  <span>{copiedKey === `${v.id}:title` ? 'Copied' : 'Copy'}</span>
                                </button>
                              </div>
                              <div className="rounded-lg bg-white dark:bg-[#161923] border border-zinc-200/70 dark:border-white/10 px-2 py-1 font-semibold text-zinc-900 dark:text-zinc-100 select-all">
                                {yt.title}
                              </div>
                            </div>

                            <div className="space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="font-bold uppercase tracking-wider text-[9.5px] text-zinc-500">Description</span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyText(`${v.id}:desc`, yt.description)}
                                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600 dark:text-[#F5CE4E]"
                                >
                                  {copiedKey === `${v.id}:desc` ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                                  <span>{copiedKey === `${v.id}:desc` ? 'Copied' : 'Copy'}</span>
                                </button>
                              </div>
                              <pre className="whitespace-pre-wrap font-sans rounded-lg bg-white dark:bg-[#161923] border border-zinc-200/70 dark:border-white/10 px-2 py-1.5 text-[10px] text-zinc-700 dark:text-zinc-300 max-h-28 overflow-y-auto select-all">
                                {yt.description}
                              </pre>
                            </div>

                            <div className="space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="font-bold uppercase tracking-wider text-[9.5px] text-zinc-500">Hashtags</span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyText(`${v.id}:tags`, yt.hashtags)}
                                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600 dark:text-[#F5CE4E]"
                                >
                                  {copiedKey === `${v.id}:tags` ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                                  <span>{copiedKey === `${v.id}:tags` ? 'Copied' : 'Copy'}</span>
                                </button>
                              </div>
                              <div className="rounded-lg bg-white dark:bg-[#161923] border border-zinc-200/70 dark:border-white/10 px-2 py-1 font-mono text-[10px] text-emerald-700 dark:text-emerald-300 select-all">
                                {yt.hashtags}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                handleCopyText(
                                  `${v.id}:all`,
                                  `TITLE:\n${yt.title}\n\nDESCRIPTION:\n${yt.description}\n\nHASHTAGS:\n${yt.hashtags}`
                                )
                              }
                              className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-[#0A0B0E] dark:bg-[#F5CE4E] px-3 py-1.5 text-[10.5px] font-bold text-white dark:text-[#0A0B0E]"
                            >
                              {copiedKey === `${v.id}:all` ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                              <span>{copiedKey === `${v.id}:all` ? 'Copied All YT Fields!' : 'Copy All for YouTube'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="flex items-center gap-1.5 pt-1">
                    <WarmTooltip content="Load this video's exact assets, timeline, and settings onto Stage" side="top">
                      <button
                        type="button"
                        onClick={() => onEditVideo(v)}
                        className="inline-flex items-center justify-center gap-1 rounded-full border border-zinc-200 dark:border-white/15 bg-[#F8FAFC] dark:bg-[#0D0F16] px-3 py-1.5 text-[11px] font-bold text-zinc-800 dark:text-zinc-100 hover:border-[#F5CE4E]"
                      >
                        <SlidersHorizontal className="h-3 w-3 text-[#F5CE4E]" />
                        <span>Load Scene</span>
                      </button>
                    </WarmTooltip>
                    {(downloadOri[v.id] ?? v.orientation) !== v.orientation && onRenderOrientation ? (
                      <button
                        type="button"
                        disabled={renderingId === v.id}
                        onClick={async () => {
                          const targetOri = downloadOri[v.id] ?? v.orientation;
                          setRenderingId(v.id);
                          try {
                            await onRenderOrientation(v, targetOri);
                          } finally {
                            setRenderingId(null);
                          }
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#F5CE4E] px-3 py-1.5 text-[11px] font-bold text-[#11131A] hover:brightness-95 disabled:opacity-60"
                      >
                        {renderingId === v.id ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Rendering...</span>
                          </>
                        ) : (
                          <>
                            <Download className="h-3.5 w-3.5" />
                            <span>Render {downloadOri[v.id]}</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <a
                        href={url}
                        download={v.filename}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#F5CE4E] px-3 py-1.5 text-[11px] font-bold text-[#11131A] hover:brightness-95"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download</span>
                      </a>
                    )}
                    <WarmTooltip content="Delete this video from Gallery" side="top">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setDeletingId(v.id);
                          try {
                            await onDeleteVideo(v.id);
                          } finally {
                            setDeletingId(null);
                          }
                        }}
                        aria-label={`Delete ${v.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-full border border-rose-500/30 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </WarmTooltip>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
