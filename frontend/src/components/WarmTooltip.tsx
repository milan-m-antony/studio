import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';

type TooltipSide = 'top' | 'bottom' | 'left' | 'right';

interface WarmGroupContextValue {
  activeId: string | null;
  isWarm: boolean;
  openDelayMs: number;
  requestOpen: (id: string, immediate?: boolean) => void;
  requestClose: (id: string) => void;
  forceCloseAll: () => void;
}

const DEFAULT_OPEN_DELAY = 360;
const WARM_COOLDOWN_MS = 780;

const WarmTooltipContext = createContext<WarmGroupContextValue | null>(null);

export function WarmTooltipProvider({
  children,
  openDelayMs = DEFAULT_OPEN_DELAY,
  warmCooldownMs = WARM_COOLDOWN_MS,
}: {
  children: ReactNode;
  openDelayMs?: number;
  warmCooldownMs?: number;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isWarm, setIsWarm] = useState(false);

  const openTimerRef = useRef<number | null>(null);
  const coolTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (coolTimerRef.current !== null) {
      window.clearTimeout(coolTimerRef.current);
      coolTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const requestOpen = useCallback(
    (id: string, immediate = false) => {
      clearTimers();
      if (isWarm || immediate) {
        setActiveId(id);
        setIsWarm(true);
        return;
      }
      openTimerRef.current = window.setTimeout(() => {
        setActiveId(id);
        setIsWarm(true);
        openTimerRef.current = null;
      }, openDelayMs);
    },
    [clearTimers, isWarm, openDelayMs]
  );

  const requestClose = useCallback(
    (id: string) => {
      if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current);
        openTimerRef.current = null;
      }
      setActiveId((prev) => (prev === id ? null : prev));
      if (coolTimerRef.current !== null) {
        window.clearTimeout(coolTimerRef.current);
      }
      coolTimerRef.current = window.setTimeout(() => {
        setIsWarm(false);
        coolTimerRef.current = null;
      }, warmCooldownMs);
    },
    [warmCooldownMs]
  );

  const forceCloseAll = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    setActiveId(null);
  }, []);

  return (
    <WarmTooltipContext.Provider
      value={{
        activeId,
        isWarm,
        openDelayMs,
        requestOpen,
        requestClose,
        forceCloseAll,
      }}
    >
      {children}
    </WarmTooltipContext.Provider>
  );
}

interface WarmTooltipProps {
  content?: string | null;
  shortcut?: string;
  side?: TooltipSide;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * React Bits Warm Tooltip:
 * - First hover warms up briefly (~360ms delay).
 * - Moving to any sibling control opens instantly (0ms) while warm.
 * - Renders via portal with automatic viewport edge flipping and clamping.
 */
export function WarmTooltip({
  content,
  shortcut,
  side = 'top',
  disabled = false,
  className = 'inline-flex',
  children,
}: WarmTooltipProps) {
  const id = useId();
  const group = useContext(WarmTooltipContext);
  const triggerRef = useRef<HTMLSpanElement | null>(null);

  const [localOpen, setLocalOpen] = useState(false);
  const localTimerRef = useRef<number | null>(null);
  const [coords, setCoords] = useState<{
    left: number;
    top: number;
    resolvedSide: TooltipSide;
  }>({ left: 0, top: 0, resolvedSide: side });

  const open = !disabled && Boolean(content) && (group ? group.activeId === id : localOpen);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let resolvedSide: TooltipSide = side;
    if (side === 'top' && rect.top < 54) resolvedSide = 'bottom';
    else if (side === 'bottom' && rect.bottom > vh - 54) resolvedSide = 'top';
    else if (side === 'left' && rect.left < 160) resolvedSide = 'right';
    else if (side === 'right' && rect.right > vw - 160) resolvedSide = 'left';

    let left = rect.left + rect.width / 2;
    let top = rect.top - 8;

    if (resolvedSide === 'bottom') {
      left = rect.left + rect.width / 2;
      top = rect.bottom + 8;
    } else if (resolvedSide === 'left') {
      left = rect.left - 8;
      top = rect.top + rect.height / 2;
    } else if (resolvedSide === 'right') {
      left = rect.right + 8;
      top = rect.top + rect.height / 2;
    }

    if (resolvedSide === 'top' || resolvedSide === 'bottom') {
      left = Math.max(88, Math.min(vw - 88, left));
    }

    setCoords((prev) =>
      prev.left === left && prev.top === top && prev.resolvedSide === resolvedSide
        ? prev
        : { left, top, resolvedSide }
    );
  }, [side]);

  const handleOpen = (immediate = false) => {
    if (disabled || !content) return;
    updatePosition();
    if (group) {
      group.requestOpen(id, immediate);
    } else {
      if (localTimerRef.current !== null) window.clearTimeout(localTimerRef.current);
      if (immediate) {
        setLocalOpen(true);
      } else {
        localTimerRef.current = window.setTimeout(() => setLocalOpen(true), DEFAULT_OPEN_DELAY);
      }
    }
  };

  const handleClose = () => {
    if (group) {
      group.requestClose(id);
    } else {
      if (localTimerRef.current !== null) {
        window.clearTimeout(localTimerRef.current);
        localTimerRef.current = null;
      }
      setLocalOpen(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onScrollOrResize = () => updatePosition();
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    return () => {
      if (localTimerRef.current !== null) window.clearTimeout(localTimerRef.current);
    };
  }, []);

  if (!content) {
    return <>{children}</>;
  }

  const transformBySide: Record<TooltipSide, string> = {
    top: 'translate(-50%, -100%)',
    bottom: 'translate(-50%, 0%)',
    left: 'translate(-100%, -50%)',
    right: 'translate(0%, -50%)',
  };

  const initialOffsetBySide: Record<TooltipSide, { x: number; y: number }> = {
    top: { x: 0, y: 4 },
    bottom: { x: 0, y: -4 },
    left: { x: 4, y: 0 },
    right: { x: -4, y: 0 },
  };

  const offset = initialOffsetBySide[coords.resolvedSide];

  return (
    <>
      <span
        ref={triggerRef}
        onMouseEnter={() => handleOpen(false)}
        onMouseLeave={handleClose}
        onFocus={() => handleOpen(true)}
        onBlur={handleClose}
        onPointerDown={() => {
          if (group) group.forceCloseAll();
          else setLocalOpen(false);
        }}
        className={className}
      >
        {children}
      </span>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <div
                style={{
                  position: 'fixed',
                  left: `${coords.left}px`,
                  top: `${coords.top}px`,
                  transform: transformBySide[coords.resolvedSide],
                  zIndex: 99999,
                  pointerEvents: 'none',
                }}
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.94, x: offset.x, y: offset.y }}
                  animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, x: offset.x * 0.5, y: offset.y * 0.5 }}
                  transition={{
                    type: 'spring',
                    stiffness: 460,
                    damping: 30,
                    mass: 0.6,
                  }}
                  role="tooltip"
                  className="max-w-[260px] rounded-xl border border-amber-400/25 dark:border-[#F5CE4E]/25 bg-[#0D1018]/95 px-2.5 py-1.5 text-[11px] font-medium leading-snug text-zinc-100 shadow-[0_10px_30px_rgba(0,0,0,0.45)] backdrop-blur-md"
                >
                  <div className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F5CE4E]" />
                    <span>{content}</span>
                    {shortcut && (
                      <kbd className="ml-0.5 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#F5CE4E]">
                        {shortcut}
                      </kbd>
                    )}
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
