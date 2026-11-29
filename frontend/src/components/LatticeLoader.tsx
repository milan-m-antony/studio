import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';

interface Props {
  label?: string;
  elapsedSec?: number | null;
  showClock?: boolean;
  className?: string;
}

const CELLS = [
  { r: 0, c: 0 },
  { r: 0, c: 1 },
  { r: 0, c: 2 },
  { r: 1, c: 0 },
  { r: 1, c: 1 },
  { r: 1, c: 2 },
  { r: 2, c: 0 },
  { r: 2, c: 1 },
  { r: 2, c: 2 },
];

export function LatticeLoader({
  label = 'Thinking',
  elapsedSec = null,
  showClock = true,
  className = '',
}: Props) {
  const [internalSec, setInternalSec] = useState(0);

  useEffect(() => {
    if (elapsedSec !== null || !showClock) return;
    const t0 = performance.now();
    setInternalSec(0);
    const iv = setInterval(() => {
      setInternalSec((performance.now() - t0) / 1000);
    }, 100);
    return () => clearInterval(iv);
  }, [elapsedSec, showClock]);

  const sec = elapsedSec !== null ? elapsedSec : internalSec;

  return (
    <div
      className={`inline-flex items-center gap-2 text-zinc-900 dark:text-zinc-100 ${className}`}
    >
      <div className="grid grid-cols-3 gap-[2.5px] p-0.5" aria-hidden="true">
        {CELLS.map((cell, idx) => {
          const waveDelay = (cell.r + cell.c) * 0.14;
          return (
            <motion.span
              key={idx}
              className="h-[4px] w-[4px] rounded-[1px] bg-current"
              animate={{
                opacity: [0.18, 1, 0.25],
                scale: [0.85, 1.08, 0.88],
              }}
              transition={{
                duration: 1.15,
                repeat: Infinity,
                ease: 'easeInOut',
                delay: waveDelay,
              }}
            />
          );
        })}
      </div>

      <span className="text-xs font-semibold tracking-tight">{label}</span>

      {showClock && (
        <span className="font-mono text-[11px] opacity-70 tabular-nums">
          {sec.toFixed(1)}s
        </span>
      )}
    </div>
  );
}
