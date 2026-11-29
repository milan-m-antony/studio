import { useEffect, useRef, useState } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import { WarmTooltip } from './WarmTooltip';

interface Props {
  onConfirm: () => void | Promise<void>;
  label?: string;
  holdMs?: number;
  compact?: boolean;
  disabled?: boolean;
  className?: string;
}

export function HoldButton({
  onConfirm,
  label = 'Hold to delete',
  holdMs = 850,
  compact = false,
  disabled = false,
  className = '',
}: Props) {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);

  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);
  const firedRef = useRef(false);

  const stopHold = () => {
    setHolding(false);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (!firedRef.current) {
      setProgress(0);
    }
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const beginHold = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (disabled || busy) return;
    firedRef.current = false;
    setHolding(true);
    startRef.current = performance.now();

    const tick = () => {
      const elapsed = performance.now() - startRef.current;
      const pct = Math.min(100, (elapsed / holdMs) * 100);
      setProgress(pct);
      if (pct >= 100) {
        firedRef.current = true;
        setHolding(false);
        setBusy(true);
        Promise.resolve(onConfirm()).finally(() => {
          setBusy(false);
          setProgress(0);
          firedRef.current = false;
        });
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const buttonNode = (
    <button
      type="button"
      disabled={disabled || busy}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={beginHold}
      onPointerUp={(e) => {
        e.stopPropagation();
        stopHold();
      }}
      onPointerLeave={stopHold}
      onPointerCancel={stopHold}
      aria-label={label}
      className={`relative overflow-hidden select-none inline-flex items-center justify-center gap-2 transition-transform active:scale-[0.98] disabled:opacity-40 ${
        compact
          ? 'rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#1B1E28] p-1.5 text-zinc-500 dark:text-zinc-400 hover:border-red-400 hover:text-red-600 dark:hover:text-red-300'
          : 'rounded-full border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-[#24171C] px-4 py-2 text-xs font-semibold text-red-700 dark:text-red-200 hover:border-red-400'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-red-600/80 to-red-500/55 ${
          holding ? 'transition-none' : 'transition-[height] duration-200 ease-out'
        }`}
        style={{ height: `${progress}%` }}
      />

      <span className="relative z-10 inline-flex items-center gap-1.5">
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Trash2 className="h-3 w-3" />
        )}
        {!compact && <span>{holding ? 'Keep holding...' : label}</span>}
      </span>
    </button>
  );

  return (
    <WarmTooltip content={holding ? 'Keep holding to confirm delete' : label} side="top">
      {buttonNode}
    </WarmTooltip>
  );
}
