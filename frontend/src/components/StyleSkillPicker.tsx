import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Layers, Sparkles } from 'lucide-react';
import { STYLE_BIBLE_LIST, getStyleBible, type StyleBibleSpec } from '../procedural/state/styleBibles.js';

interface Props {
  value: string;
  disabled?: boolean;
  onChange: (styleSkillId: string) => void;
}

function hexNumToCss(n: number): string {
  return `#${Number(n || 0).toString(16).padStart(6, '0')}`;
}

function extractYouTubeId(url?: string): string | null {
  if (!url || typeof url !== 'string') return null;
  const m = url.match(/(?:youtube\.com\/shorts\/|youtu\.be\/|youtube\.com\/watch\?v=)([A-Za-z0-9_-]{6,15})/);
  return m ? m[1] : null;
}

function StylePreviewMedia({ bible }: { bible: StyleBibleSpec }) {
  const [imgFailed, setImgFailed] = useState(false);
  const ytId = extractYouTubeId(bible.references?.[0]);

  useEffect(() => {
    setImgFailed(false);
  }, [bible.id, ytId]);

  if (ytId && !imgFailed) {
    return (
      <div className="relative w-full h-[144px] rounded-lg overflow-hidden border border-black/15 dark:border-white/15 bg-black shadow-inner">
        <img
          src={`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`}
          alt={`${bible.name} YouTube reference`}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
        <div className="absolute top-2 left-2 flex items-center gap-1">
          <span
            className={`rounded-full px-1.5 py-0.5 text-[9px] font-extrabold font-mono text-white shadow ${
              bible.use3D ? 'bg-emerald-600/95' : 'bg-amber-600/95'
            }`}
          >
            {bible.use3D ? '3D' : '2D'}
          </span>
          <span className="rounded-full bg-black/75 px-1.5 py-0.5 text-[8.5px] font-semibold text-white">
            YT Ref
          </span>
        </div>
      </div>
    );
  }
  return <StylePreviewArtwork bible={bible} />;
}

function StylePreviewArtwork({ bible }: { bible: StyleBibleSpec }) {
  const skyTop = hexNumToCss(bible.skyTopHex);
  const skyBot = hexNumToCss(bible.skyHorizonHex);
  const ground = bible.groundHex || '#475569';
  const ink = bible.inkHex || '#1c1917';
  const accent = bible.accentHex || '#f5ce4e';
  const id = bible.id;
  const gradId = `prev-sky-${id}`;

  return (
    <svg
      viewBox="0 0 248 144"
      className="w-full h-[144px] rounded-lg border border-black/15 dark:border-white/15 bg-black shadow-inner"
      role="img"
      aria-label={`${bible.name} visual preview`}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={skyTop} />
          <stop offset="100%" stopColor={skyBot} />
        </linearGradient>
      </defs>

      {/* Sky / Backdrop */}
      <rect x="0" y="0" width="248" height="144" fill={`url(#${gradId})`} />

      {id === 'video-rick-clips-3d-stickman' && (
        <>
          <polygon points="0,94 248,94 248,144 0,144" fill={ground} />
          <polygon points="88,94 160,94 218,144 30,144" fill="#94a3b8" opacity="0.55" />
          <rect x="14" y="54" width="44" height="44" fill="#92400e" stroke={ink} strokeWidth="2.2" />
          <polygon points="10,54 36,36 62,54" fill="#78350f" stroke={ink} strokeWidth="2.2" />
          <circle cx="204" cy="60" r="18" fill="#15803d" stroke={ink} strokeWidth="2.2" />
          <rect x="200" y="76" width="8" height="20" fill="#78350f" stroke={ink} strokeWidth="2" />
          <ellipse cx="124" cy="116" rx="22" ry="5" fill="#0f172a" opacity="0.35" />
          <rect x="111" y="74" width="26" height="36" rx="13" fill="#2563eb" stroke={ink} strokeWidth="2.5" />
          <circle cx="124" cy="56" r="17" fill="#fffdf7" stroke={ink} strokeWidth="2.5" />
          <circle cx="120" cy="54" r="2.2" fill={ink} />
          <circle cx="129" cy="54" r="2.2" fill={ink} />
          <path d="M119 62 Q124 66 129 62" stroke={ink} strokeWidth="2" fill="none" />
          <line x1="112" y1="84" x2="96" y2="70" stroke={ink} strokeWidth="2.5" strokeLinecap="round" />
        </>
      )}

      {id === 'video-zack-d-3d-explainer' && (
        <>
          <rect x="0" y="96" width="248" height="48" fill="#1e293b" />
          <ellipse cx="124" cy="112" rx="68" ry="14" fill="#334155" stroke="#475569" strokeWidth="1.5" />
          <rect x="88" y="42" width="72" height="62" rx="10" fill="#475569" stroke="#94a3b8" strokeWidth="1.5" />
          <ellipse cx="124" cy="72" rx="18" ry="20" fill="#ef4444" opacity="0.88" />
          <circle cx="124" cy="72" r="9" fill="#fef08a" opacity="0.9" />
          <line x1="145" y1="62" x2="188" y2="44" stroke={accent} strokeWidth="1.8" />
          <rect x="184" y="34" width="48" height="16" rx="3" fill="#0f172a" stroke={accent} strokeWidth="1.2" />
          <line x1="191" y1="42" x2="225" y2="42" stroke="#f8fafc" strokeWidth="2" />
        </>
      )}

      {id === 'video-fern-3d-noir-documentary' && (
        <>
          <rect x="0" y="98" width="248" height="46" fill="#0b0f17" />
          <polygon points="94,18 154,18 192,126 56,126" fill="#38bdf8" opacity="0.14" />
          <rect x="16" y="34" width="42" height="72" fill="#111827" stroke="#1f2937" strokeWidth="1.5" />
          <rect x="188" y="28" width="44" height="78" fill="#111827" stroke="#1f2937" strokeWidth="1.5" />
          <rect x="115" y="72" width="18" height="34" rx="8" fill="#1f2937" />
          <circle cx="124" cy="56" r="11" fill="#374151" />
          <circle cx="124" cy="56" r="28" fill="none" stroke={accent} strokeWidth="1.5" strokeDasharray="4 3" />
          <line x1="42" y1="12" x2="32" y2="54" stroke="#94a3b8" strokeWidth="1" opacity="0.45" />
          <line x1="176" y1="22" x2="164" y2="70" stroke="#94a3b8" strokeWidth="1" opacity="0.45" />
        </>
      )}

      {id === 'video-engineered-within-3d-cutaway' && (
        <>
          <rect x="0" y="98" width="248" height="46" fill="#1e293b" />
          <rect x="46" y="30" width="156" height="84" rx="10" fill="#1e293b" fillOpacity="0.4" stroke="#38bdf8" strokeWidth="1.8" strokeDasharray="5 3" />
          <circle cx="96" cy="72" r="24" fill="none" stroke={accent} strokeWidth="5" strokeDasharray="8 4" />
          <circle cx="96" cy="72" r="10" fill="#475569" stroke={accent} strokeWidth="2" />
          <circle cx="144" cy="78" r="18" fill="none" stroke="#38bdf8" strokeWidth="4.5" strokeDasharray="6 4" />
          <circle cx="144" cy="78" r="7" fill="#0f172a" stroke="#38bdf8" strokeWidth="2" />
          <path d="M56 100 Q124 44 190 56" stroke={accent} strokeWidth="2.5" fill="none" />
        </>
      )}

      {id === 'video-three-d-series-civil-physics' && (
        <>
          <rect x="0" y="0" width="248" height="144" fill="#000000" />
          <rect x="38" y="88" width="172" height="22" fill="#334155" stroke="#94a3b8" strokeWidth="1.5" />
          <rect x="64" y="38" width="120" height="40" rx="6" fill="#1e293b" stroke="#06b6d4" strokeWidth="2" />
          <path d="M74 58 L168 58" stroke="#06b6d4" strokeWidth="3.5" />
          <polygon points="168,52 180,58 168,64" fill="#06b6d4" />
          <path d="M124 22 L124 80" stroke="#ef4444" strokeWidth="3" />
          <polygon points="118,76 124,86 130,76" fill="#ef4444" />
        </>
      )}

      {id === 'video-guldies-claymation-stopmotion' && (
        <>
          <rect x="0" y="96" width="248" height="48" fill={ground} />
          <ellipse cx="58" cy="96" rx="34" ry="18" fill="#86efac" />
          <ellipse cx="192" cy="98" rx="38" ry="20" fill="#93c5fd" />
          <ellipse cx="124" cy="112" rx="28" ry="7" fill="#0f172a" opacity="0.18" />
          <path d="M104 98 Q106 58 124 58 Q142 58 144 98 Z" fill={accent} />
          <circle cx="124" cy="48" r="18" fill={accent} />
          <circle cx="118" cy="46" r="3" fill="#1c1917" />
          <circle cx="130" cy="46" r="3" fill="#1c1917" />
          <ellipse cx="116" cy="40" rx="5" ry="2.5" fill="#ffffff" opacity="0.45" />
        </>
      )}

      {id === 'video-pixelatepast-blocky-storytime' && (
        <>
          <rect x="0" y="96" width="248" height="48" fill={ground} />
          <rect x="16" y="42" width="44" height="54" fill="#e11d48" stroke={ink} strokeWidth="2" />
          <rect x="186" y="34" width="46" height="62" fill="#2563eb" stroke={ink} strokeWidth="2" />
          <rect x="110" y="64" width="28" height="30" fill="#16a34a" stroke={ink} strokeWidth="2" />
          <rect x="112" y="38" width="24" height="24" fill="#fde047" stroke={ink} strokeWidth="2" />
          <rect x="112" y="94" width="11" height="18" fill="#1e293b" stroke={ink} strokeWidth="1.5" />
          <rect x="125" y="94" width="11" height="18" fill="#1e293b" stroke={ink} strokeWidth="1.5" />
          <rect x="117" y="46" width="4" height="4" fill={ink} />
          <rect x="127" y="46" width="4" height="4" fill={ink} />
        </>
      )}

      {id === 'video-zelva-25d-parallax-story' && (
        <>
          <polygon points="0,104 60,54 115,96 175,48 248,104 248,144 0,144" fill="#1e293b" opacity="0.7" />
          <polygon points="0,120 44,68 88,120" fill="#0f172a" />
          <polygon points="154,122 204,64 248,122" fill="#0f172a" />
          <rect x="0" y="108" width="248" height="36" fill={ground} opacity="0.92" />
          <circle cx="124" cy="74" r="14" fill="#e2e8f0" stroke={ink} strokeWidth="2" />
          <rect x="114" y="88" width="20" height="28" rx="6" fill="#475569" stroke={ink} strokeWidth="2" />
        </>
      )}

      {id === 'video-all-answers-science-paradox' && (
        <>
          {Array.from({ length: 12 }).map((_, i) => (
            <line key={`vx-${i}`} x1={i * 22} y1="0" x2={i * 22} y2="144" stroke="#38bdf8" strokeOpacity="0.14" strokeWidth="1" />
          ))}
          {Array.from({ length: 7 }).map((_, i) => (
            <line key={`hy-${i}`} x1="0" y1={i * 22} x2="248" y2={i * 22} stroke="#38bdf8" strokeOpacity="0.14" strokeWidth="1" />
          ))}
          <rect x="28" y="64" width="46" height="54" fill="#ef4444" fillOpacity="0.3" stroke="#ef4444" strokeWidth="2" />
          <rect x="98" y="34" width="46" height="84" fill="#22c55e" fillOpacity="0.3" stroke="#22c55e" strokeWidth="2" />
          <rect x="166" y="42" width="56" height="26" rx="4" fill="#0f172a" stroke={accent} strokeWidth="1.6" />
          <line x1="176" y1="55" x2="212" y2="55" stroke={accent} strokeWidth="3" />
        </>
      )}

      {id === 'video-cgp-grey-stickman-essay' && (
        <>
          <rect x="0" y="114" width="248" height="30" fill={ground} />
          <rect x="136" y="24" width="90" height="58" rx="4" fill="#ffffff" stroke={ink} strokeWidth="2.5" />
          <rect x="148" y="36" width="32" height="20" fill="#dc2626" stroke={ink} strokeWidth="1.5" />
          <circle cx="72" cy="56" r="18" fill="#ffffff" stroke={ink} strokeWidth="3" />
          <circle cx="66" cy="54" r="5" fill="none" stroke={ink} strokeWidth="2" />
          <circle cx="78" cy="54" r="5" fill="none" stroke={ink} strokeWidth="2" />
          <line x1="72" y1="74" x2="72" y2="104" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
          <line x1="72" y1="84" x2="108" y2="66" stroke={ink} strokeWidth="3" strokeLinecap="round" />
          <line x1="72" y1="104" x2="62" y2="122" stroke={ink} strokeWidth="3" strokeLinecap="round" />
          <line x1="72" y1="104" x2="82" y2="122" stroke={ink} strokeWidth="3" strokeLinecap="round" />
        </>
      )}

      {id === 'video-vox-editorial-explainer' && (
        <>
          <rect x="18" y="20" width="112" height="104" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
          <rect x="26" y="32" width="96" height="16" fill={accent} />
          <line x1="30" y1="40" x2="112" y2="40" stroke="#0f172a" strokeWidth="3" />
          <rect x="32" y="64" width="16" height="46" fill="#0f172a" />
          <rect x="56" y="52" width="16" height="58" fill="#0f172a" />
          <rect x="80" y="38" width="16" height="72" fill="#dc2626" />
          <rect x="142" y="32" width="88" height="82" fill="#e2e8f0" stroke="#0f172a" strokeWidth="1.5" />
          <circle cx="186" cy="70" r="20" fill="none" stroke="#dc2626" strokeWidth="3" />
        </>
      )}

      {id === 'video-minutephysics-whiteboard-doodle' && (
        <>
          <path d="M26 96 Q64 40 104 94 T182 88" fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" />
          <circle cx="196" cy="52" r="20" fill="none" stroke="#0284c7" strokeWidth="2.5" strokeDasharray="5 3" />
          <circle cx="196" cy="52" r="5" fill="#dc2626" />
          <circle cx="54" cy="46" r="14" fill="none" stroke={ink} strokeWidth="2.5" />
          <line x1="54" y1="60" x2="54" y2="86" stroke={ink} strokeWidth="2.5" />
        </>
      )}

      {id === 'video-paint-explainer-comic-listicle' && (
        <>
          <rect x="0" y="0" width="248" height="24" fill="#ffffff" stroke={ink} strokeWidth="2.5" />
          <line x1="48" y1="12" x2="200" y2="12" stroke={ink} strokeWidth="4" />
          <rect x="0" y="108" width="248" height="36" fill={ground} />
          <ellipse cx="52" cy="50" rx="22" ry="11" fill="#ffffff" stroke={ink} strokeWidth="2" />
          <circle cx="106" cy="66" r="24" fill="#ffffff" stroke={ink} strokeWidth="3" />
          <circle cx="98" cy="62" r="3" fill={ink} />
          <circle cx="114" cy="62" r="3" fill={ink} />
          <path d="M96 76 Q106 82 116 74" stroke={ink} strokeWidth="2.5" fill="none" />
          <line x1="106" y1="90" x2="106" y2="118" stroke={ink} strokeWidth="3" />
          <rect x="152" y="48" width="76" height="28" fill="#ef4444" stroke={ink} strokeWidth="2.5" />
          <line x1="164" y1="62" x2="216" y2="62" stroke="#facc15" strokeWidth="5" />
        </>
      )}

      {id === 'video-aimkid-rubber-hose-cartoon' && (
        <>
          <ellipse cx="124" cy="148" rx="165" ry="52" fill={ground} stroke={ink} strokeWidth="4" />
          <path d="M72 48 Q100 30 132 46" stroke={ink} strokeWidth="3" fill="none" />
          <ellipse cx="124" cy="78" rx="18" ry="22" fill="#ff3366" stroke={ink} strokeWidth="3.5" />
          <circle cx="124" cy="48" r="17" fill="#ffffff" stroke={ink} strokeWidth="3.5" />
          <path d="M106 72 Q78 52 68 78" stroke={ink} strokeWidth="3.5" fill="none" strokeLinecap="round" />
          <path d="M142 74 Q170 50 182 76" stroke={ink} strokeWidth="3.5" fill="none" strokeLinecap="round" />
          <path d="M114 98 Q98 118 110 124" stroke={ink} strokeWidth="3.5" fill="none" strokeLinecap="round" />
          <path d="M134 98 Q154 114 146 124" stroke={ink} strokeWidth="3.5" fill="none" strokeLinecap="round" />
        </>
      )}

      {id === 'video-mythic-shadow-puppet-theater' && (
        <>
          <circle cx="124" cy="72" r="64" fill="#fbbf24" opacity="0.25" />
          <rect x="0" y="114" width="248" height="30" fill={ground} />
          <polygon points="106,36 124,20 142,36 136,54 112,54" fill={ink} />
          <rect x="110" y="54" width="28" height="44" rx="4" fill={ink} />
          <line x1="110" y1="64" x2="82" y2="80" stroke={ink} strokeWidth="4" />
          <line x1="138" y1="64" x2="168" y2="52" stroke={ink} strokeWidth="4" />
          <line x1="82" y1="80" x2="82" y2="144" stroke="#78350f" strokeWidth="2.5" />
          <line x1="168" y1="52" x2="168" y2="144" stroke="#78350f" strokeWidth="2.5" />
        </>
      )}

      {id === 'video-ghibli-anime-cooking-asmr' && (
        <>
          <rect x="20" y="16" width="110" height="82" fill="#312e81" stroke="#78350f" strokeWidth="3.5" />
          <line x1="75" y1="16" x2="75" y2="98" stroke="#78350f" strokeWidth="2.5" />
          <line x1="34" y1="24" x2="26" y2="56" stroke="#93c5fd" strokeWidth="1.2" opacity="0.65" />
          <line x1="94" y1="30" x2="86" y2="66" stroke="#93c5fd" strokeWidth="1.2" opacity="0.65" />
          <rect x="0" y="102" width="248" height="42" fill={ground} />
          <circle cx="192" cy="48" r="14" fill="#fb923c" opacity="0.85" />
          <rect x="150" y="88" width="52" height="18" rx="4" fill="#1e293b" />
          <path d="M168 84 Q162 70 172 58" stroke="#ffffff" strokeOpacity="0.65" strokeWidth="3" fill="none" />
          <path d="M186 84 Q192 68 182 54" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="3" fill="none" />
        </>
      )}

      {/* Engine pill overlay */}
      <g transform="translate(8, 8)">
        <rect
          x="0"
          y="0"
          width="32"
          height="16"
          rx="8"
          fill={bible.use3D ? '#059669' : '#d97706'}
        />
        <text
          x="16"
          y="11"
          textAnchor="middle"
          fill="#ffffff"
          fontSize="9"
          fontWeight="800"
          fontFamily="ui-monospace, monospace"
        >
          {bible.use3D ? '3D' : '2D'}
        </text>
      </g>
    </svg>
  );
}

export function StyleSkillPicker({ value, disabled = false, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [hoveredId, setHoveredId] = useState<string>(value || 'video-rick-clips-3d-stickman');
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 120, left: 20 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const selectedBible = useMemo(() => getStyleBible(value), [value]);
  const hoveredBible = useMemo(() => getStyleBible(hoveredId || value), [hoveredId, value]);

  const styles3D = useMemo(() => STYLE_BIBLE_LIST.filter((b) => b.use3D), []);
  const styles2D = useMemo(() => STYLE_BIBLE_LIST.filter((b) => !b.use3D), []);

  useEffect(() => {
    setHoveredId(selectedBible.id);
  }, [selectedBible.id]);

  useEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const popW = Math.min(560, window.innerWidth - 24);
      const popH = 430;
      const left = Math.min(Math.max(12, rect.left), Math.max(12, window.innerWidth - popW - 12));
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const top =
        spaceBelow >= popH
          ? rect.bottom + 6
          : Math.max(12, Math.min(window.innerHeight - popH - 12, rect.top - popH - 6));
      setMenuPos({ top, left });
    };
    updatePosition();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('resize', updatePosition);
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const triggerTitle =
    selectedBible.id === 'video-rick-clips-3d-stickman'
      ? 'Lit 3D + Bean Cutout · Rick Clips'
      : selectedBible.name;

  return (
    <div className="relative w-full">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        aria-label="Visual Style & 16 Video Style Skills"
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#08090F] px-2 py-1.5 text-[10.5px] font-semibold text-zinc-800 dark:text-[#F5CE4E] hover:border-[#F5CE4E] transition-colors disabled:opacity-50"
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <span
            className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider ${
              selectedBible.use3D
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30'
            }`}
          >
            {selectedBible.use3D ? '3D' : '2D'}
          </span>
          <span className="truncate">{triggerTitle}</span>
        </span>
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            style={{ top: `${menuPos.top}px`, left: `${menuPos.left}px` }}
            className="fixed z-[9999] w-[min(94vw,560px)] rounded-2xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0F111A] shadow-2xl overflow-hidden grid grid-cols-[1fr_260px]"
          >
          {/* Left Column: 16 Styles grouped cleanly by 3D vs 2D */}
          <div className="max-h-[420px] overflow-y-auto border-r border-zinc-200/80 dark:border-white/10 p-2 space-y-2">
            <div>
              <div className="px-2 py-1 text-[9.5px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-300 flex items-center gap-1">
                <Layers className="h-3 w-3" /> 3D Engine Styles (Three.js · {styles3D.length})
              </div>
              <div className="space-y-0.5">
                {styles3D.map((b) => {
                  const isSelected = b.id === selectedBible.id;
                  const isHovered = b.id === hoveredBible.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onMouseEnter={() => setHoveredId(b.id)}
                      onFocus={() => setHoveredId(b.id)}
                      onClick={() => {
                        onChange(b.id);
                        setOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] transition-colors ${
                        isSelected
                          ? 'bg-[#0A0B0E] text-[#F5CE4E] dark:bg-[#F5CE4E] dark:text-[#0A0B0E] font-bold'
                          : isHovered
                          ? 'bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-white'
                          : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span className="shrink-0 rounded px-1 py-0.5 text-[8.5px] font-mono font-bold bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                          3D
                        </span>
                        <span className="truncate">
                          {b.id === 'video-rick-clips-3d-stickman'
                            ? 'Lit 3D + Bean Cutout · Rick Clips'
                            : b.name}
                        </span>
                      </span>
                      {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="px-2 py-1 text-[9.5px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-300 flex items-center gap-1">
                <Sparkles className="h-3 w-3" /> 2D Engine Styles (Vector / Canvas · {styles2D.length})
              </div>
              <div className="space-y-0.5">
                {styles2D.map((b) => {
                  const isSelected = b.id === selectedBible.id;
                  const isHovered = b.id === hoveredBible.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onMouseEnter={() => setHoveredId(b.id)}
                      onFocus={() => setHoveredId(b.id)}
                      onClick={() => {
                        onChange(b.id);
                        setOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] transition-colors ${
                        isSelected
                          ? 'bg-[#0A0B0E] text-[#F5CE4E] dark:bg-[#F5CE4E] dark:text-[#0A0B0E] font-bold'
                          : isHovered
                          ? 'bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-white'
                          : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span className="shrink-0 rounded px-1 py-0.5 text-[8.5px] font-mono font-bold bg-amber-500/20 text-amber-700 dark:text-amber-300">
                          2D
                        </span>
                        <span className="truncate">{b.name}</span>
                      </span>
                      {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: Live Visual Hover Preview */}
          <div className="p-3 flex flex-col justify-between bg-zinc-50/70 dark:bg-[#090B12]">
            <div className="space-y-2.5">
              <StylePreviewMedia bible={hoveredBible} />

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11.5px] font-extrabold text-zinc-900 dark:text-white leading-tight">
                    {hoveredBible.id === 'video-rick-clips-3d-stickman'
                      ? 'Lit 3D + Bean Cutout · Rick Clips'
                      : hoveredBible.name}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                      hoveredBible.use3D
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {hoveredBible.use3D ? 'Three.js 3D Stage' : '2D Vector / Canvas'}
                  </span>
                  <span className="rounded-full bg-zinc-200/80 dark:bg-white/10 px-1.5 py-0.5 text-[9px] font-mono text-zinc-700 dark:text-zinc-300">
                    {hoveredBible.posterizeFps > 0 ? `${hoveredBible.posterizeFps}fps Stepped` : 'Smooth Motion'}
                  </span>
                  <span className="rounded-full bg-zinc-200/80 dark:bg-white/10 px-1.5 py-0.5 text-[9px] font-mono text-zinc-700 dark:text-zinc-300">
                    {hoveredBible.characterMode.replace(/_/g, ' ')}
                  </span>
                </div>
                <p className="text-[10px] leading-relaxed text-zinc-600 dark:text-zinc-400 line-clamp-4">
                  {hoveredBible.directorRules}
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-zinc-200/70 dark:border-white/10 flex items-center justify-between">
              <span className="text-[9.5px] font-semibold text-zinc-500 dark:text-zinc-400">
                Palette
              </span>
              <div className="flex items-center gap-1">
                {[
                  hexNumToCss(hoveredBible.skyTopHex),
                  hexNumToCss(hoveredBible.skyHorizonHex),
                  hoveredBible.groundHex,
                  hoveredBible.inkHex,
                  hoveredBible.accentHex,
                ].map((c, idx) => (
                  <span
                    key={`${c}-${idx}`}
                    title={c}
                    style={{ backgroundColor: c }}
                    className="h-3.5 w-3.5 rounded-full border border-black/20 dark:border-white/25"
                  />
                ))}
              </div>
            </div>
          </div>
        </div>,
          document.body
        )}
    </div>
  );
}
