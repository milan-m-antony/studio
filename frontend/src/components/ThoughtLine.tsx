import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Sparkles } from 'lucide-react';
import { LatticeLoader } from './LatticeLoader';

export interface ThoughtStep {
  title: string;
  detail: string;
  ms: number;
}

interface Props {
  isThinking: boolean;
  steps: ThoughtStep[];
  durationSec: number | null;
  summary?: string;
}

export function ThoughtLine({
  isThinking,
  steps,
  durationSec,
  summary,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const [liveSec, setLiveSec] = useState(0);

  useEffect(() => {
    if (!isThinking) {
      setLiveSec(0);
      setExpanded(false);
      return;
    }
    const start = performance.now();
    setLiveSec(0);
    const iv = setInterval(() => {
      setLiveSec((performance.now() - start) / 1000);
    }, 100);
    return () => clearInterval(iv);
  }, [isThinking]);

  if (!isThinking && durationSec === null && steps.length === 0) {
    return null;
  }

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#141720] px-3 py-2 text-xs">
      <button
        type="button"
        onClick={() => !isThinking && setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <div className="flex items-center gap-2 min-w-0">
          {isThinking ? (
            <LatticeLoader label="Thinking" elapsedSec={liveSec} />
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-[#F5CE4E]" />
              <span className="font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                Thought for{' '}
                <span className="font-mono text-zinc-950 dark:text-white">
                  {(durationSec ?? 0).toFixed(2)}s
                </span>
                {summary ? (
                  <span className="ml-2 font-normal text-zinc-500 dark:text-zinc-400">
                    &mdash; {summary}
                  </span>
                ) : null}
              </span>
            </>
          )}
        </div>

        {!isThinking && steps.length > 0 && (
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform duration-150 ${
              expanded ? 'rotate-180' : ''
            }`}
          />
        )}
      </button>

      <AnimatePresence initial={false}>
        {(isThinking || expanded) && steps.length > 0 && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="overflow-hidden"
          >
            <div className="mt-2 space-y-1.5 border-t border-zinc-200 dark:border-white/10 pt-2">
              {steps.map((st, idx) => (
                <div
                  key={`${st.title}-${idx}`}
                  className="flex items-start justify-between gap-3 text-[11px]"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                      {st.title}
                    </span>
                    {st.detail && (
                      <div className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400 break-words">
                        {st.detail}
                      </div>
                    )}
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-zinc-400">
                    {st.ms.toFixed(0)}ms
                  </span>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
