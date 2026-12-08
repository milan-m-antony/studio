import type { MouseEvent, ReactNode } from 'react';
import { motion } from 'framer-motion';

export type PocketTone = 'amber' | 'sky' | 'pink' | 'emerald' | 'slate';

const TONE_CLASSES: Record<
  PocketTone,
  { outer: string; lip: string; pill: string }
> = {
  amber: {
    outer: 'bg-[#F5CE4E] dark:bg-[#B48A1E]',
    lip: 'bg-[#FDE28A]/75 dark:bg-[#D9A72A]/40',
    pill: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
  },
  sky: {
    outer: 'bg-[#2BA4FF] dark:bg-[#196BB8]',
    lip: 'bg-[#73C4FF]/70 dark:bg-[#3898EC]/40',
    pill: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200',
  },
  pink: {
    outer: 'bg-[#FF80D6] dark:bg-[#B6418F]',
    lip: 'bg-[#FFB0E6]/70 dark:bg-[#D95FB0]/40',
    pill: 'bg-pink-100 text-pink-800 dark:bg-pink-500/20 dark:text-pink-200',
  },
  emerald: {
    outer: 'bg-[#3DD598] dark:bg-[#17825A]',
    lip: 'bg-[#7BE6BB]/70 dark:bg-[#29B07C]/40',
    pill: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
  },
  slate: {
    outer: 'bg-[#CBD5E1] dark:bg-[#2B3142]',
    lip: 'bg-[#E2E8F0]/80 dark:bg-[#3E475E]/50',
    pill: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  },
};

export interface PocketSlice {
  id: string;
  badgeText?: string;
  badgeBg?: string;
  label: string;
  meta?: string;
  onClick?: () => void;
  onMouseEnter?: (e: MouseEvent<HTMLElement>) => void;
  onMouseLeave?: () => void;
  action?: ReactNode;
}

interface Props {
  tone?: PocketTone;
  topPeek?: ReactNode;
  slices?: PocketSlice[];
  title: string;
  subtitle?: string;
  footerLeft?: ReactNode;
  footerRight?: ReactNode;
  actions?: ReactNode;
  onTitleClick?: () => void;
  delay?: number;
}

export function CurvedPocketCard({
  tone = 'sky',
  topPeek,
  slices = [],
  title,
  subtitle,
  footerLeft,
  footerRight,
  actions,
  onTitleClick,
  delay = 0,
}: Props) {
  const palette = TONE_CLASSES[tone];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, delay }}
      className={`group relative ${topPeek ? 'pt-3' : 'pt-0'}`}
    >
      {topPeek && (
        <div className="relative z-20 mx-auto mb-1.5 flex items-center justify-center px-4">
          {topPeek}
        </div>
      )}

      <div
        className={`relative z-10 rounded-[28px] p-2.5 shadow-[0_12px_30px_rgba(0,0,0,0.08)] dark:shadow-[0_14px_34px_rgba(0,0,0,0.45)] transition-transform duration-200 group-hover:-translate-y-0.5 ${palette.outer}`}
      >
        <div className={`mx-auto mb-1.5 h-3 w-[68%] rounded-t-xl ${palette.lip}`} />

        {slices.length > 0 && (
          <div className="relative z-10 -mb-3 space-y-0">
            {slices.map((s, idx) => (
              <div
                key={s.id}
                onClick={s.onClick}
                onMouseEnter={s.onMouseEnter}
                onMouseLeave={s.onMouseLeave}
                style={{
                  marginLeft: `${Math.max(0, (slices.length - 1 - idx) * 6)}px`,
                  marginRight: `${Math.max(0, (slices.length - 1 - idx) * 6)}px`,
                }}
                className={`flex items-center justify-between gap-2 rounded-t-[18px] bg-white dark:bg-[#1A1D27] px-3.5 pt-2.5 pb-4 text-xs shadow-[0_-4px_12px_rgba(0,0,0,0.06)] border-t border-x border-black/5 dark:border-white/10 transition-colors ${
                  s.onClick ? 'cursor-pointer hover:bg-zinc-50 dark:hover:bg-[#222634]' : ''
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {s.badgeText && (
                    <span
                      className={`flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full px-1.5 text-[10px] font-bold text-white ${
                        s.badgeBg || 'bg-zinc-900 dark:bg-zinc-700'
                      }`}
                    >
                      {s.badgeText}
                    </span>
                  )}
                  <span className="truncate font-semibold text-zinc-900 dark:text-zinc-100">
                    {s.label}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {s.meta && (
                    <span className="font-mono text-[10.5px] text-zinc-500 dark:text-zinc-400">
                      {s.meta}
                    </span>
                  )}
                  {s.action}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="relative z-20 rounded-[22px] bg-white dark:bg-[#13161F] px-4 py-4 shadow-[0_-4px_18px_rgba(0,0,0,0.08)] border border-black/5 dark:border-white/10">
          <div onClick={onTitleClick} className={onTitleClick ? 'cursor-pointer' : undefined}>
            <h3 className="text-center text-sm font-bold text-zinc-950 dark:text-white line-clamp-2 leading-snug group-hover:text-[#D97706] dark:group-hover:text-[#F5CE4E] transition-colors">
              {title}
            </h3>
            {subtitle && (
              <p className="mt-1 text-center text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400 line-clamp-2">
                {subtitle}
              </p>
            )}
          </div>

          {(footerLeft || footerRight) && (
            <div className="mt-3 flex items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-white/5">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 truncate">
                {footerLeft}
              </div>
              <div className="font-mono text-xs font-bold text-zinc-950 dark:text-white shrink-0">
                {footerRight}
              </div>
            </div>
          )}

          {actions && (
            <div className="mt-3 flex items-center justify-between gap-2 pt-2.5 border-t border-zinc-100 dark:border-white/5">
              {actions}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
