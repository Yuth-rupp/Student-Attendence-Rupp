import React, { type ReactNode, useState } from 'react';
import {
  Archive,
  Ban,
  CheckCircle2,
  Clock,
  FileText,
  Radio,
  XCircle,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { AttendanceStatus } from '../../types/models';

export type RingGaugeTone = 'violet' | 'present' | 'late' | 'absent' | 'lime';

export const RingGauge: React.FC<{
  value: number | null;
  max?: number;
  size?: number;
  strokeWidth?: number;
  tone?: RingGaugeTone;
  displayText?: string;
  sublabel?: string;
  ariaLabel?: string;
  className?: string;
}> = ({
  value,
  max = 100,
  size = 112,
  strokeWidth = 10,
  tone = 'violet',
  displayText,
  sublabel,
  ariaLabel,
  className = '',
}) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = value === null ? 0 : Math.max(0, Math.min(max, value));
  const ratio = max > 0 ? clamped / max : 0;
  const dashOffset = circumference * (1 - ratio);

  const strokeClass: Record<RingGaugeTone, string> = {
    violet: 'stroke-violet',
    present: 'stroke-present',
    late: 'stroke-late',
    absent: 'stroke-absent',
    lime: 'stroke-lime',
  };

  const textClass: Record<RingGaugeTone, string> = {
    violet: 'text-violet-ink',
    present: 'text-present-ink',
    late: 'text-late-ink',
    absent: 'text-absent-ink',
    lime: 'text-lime',
  };

  const centerText = displayText ?? (value === null ? '—' : `${Math.round(value)}%`);

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={ariaLabel ?? `${centerText}${sublabel ? ` ${sublabel}` : ''}`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className="stroke-surface-subtle dark:stroke-white/10"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className={`${strokeClass[tone]} transition-[stroke-dashoffset] duration-300 ease-out`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
        <span
          className={`font-display font-extrabold tabular-nums leading-none ${
            size >= 110 ? 'text-[26px]' : size >= 84 ? 'text-[20px]' : 'text-[16px]'
          } ${value === null ? 'text-ink-muted' : textClass[tone]}`}
        >
          {centerText}
        </span>
        {sublabel && (
          <span className="text-[12px] font-semibold text-ink-muted mt-1 leading-tight max-w-full truncate">
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
};

const AVATAR_TONES = [
  'bg-violet-soft text-violet-ink border-violet/25',
  'bg-present-soft text-present-ink border-present/25',
  'bg-leave-soft text-leave-ink border-leave/25',
  'bg-late-soft text-late-ink border-late/25',
  'bg-absent-soft text-absent-ink border-absent/25',
  'bg-surface-subtle text-ink border-line-strong',
];

function getInitials(name: string): string {
  const cleaned = name.replace(/\([^)]*\)/g, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function hashSeed(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

/**
 * Deterministic 2-letter initials avatar chip using high-contrast WCAG AA semantic pairs.
 */
export const AvatarChip: React.FC<{
  name: string;
  seed?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ name, seed, size = 'md', className = '' }) => {
  const tone = AVATAR_TONES[hashSeed(seed || name) % AVATAR_TONES.length];
  const sizing =
    size === 'sm'
      ? 'w-8 h-8 text-[12px] rounded-[10px]'
      : size === 'lg'
        ? 'w-12 h-12 text-[16px] rounded-[14px]'
        : 'w-9 h-9 text-[13px] rounded-[11px]';

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center shrink-0 font-display font-extrabold border select-none ${sizing} ${tone} ${className}`}
    >
      {getInitials(name)}
    </span>
  );
};

export const SparklineBar: React.FC<{
  present: number;
  late: number;
  absent: number;
  leave?: number;
  height?: number;
  className?: string;
}> = ({ present, late, absent, leave = 0, height = 8, className = '' }) => {
  const total = present + late + absent + leave;
  if (total === 0) {
    return <div className={`w-full rounded-full bg-unmarked/60 ${className}`} style={{ height }} />;
  }
  const pPct = (present / total) * 100;
  const lPct = (late / total) * 100;
  const aPct = (absent / total) * 100;
  const ePct = (leave / total) * 100;

  return (
    <div
      className={`w-full flex overflow-hidden rounded-full bg-surface-subtle ${className}`}
      style={{ height }}
      aria-hidden="true"
    >
      {pPct > 0 && <div className="bg-present h-full" style={{ width: `${pPct}%` }} />}
      {lPct > 0 && <div className="bg-late h-full" style={{ width: `${lPct}%` }} />}
      {aPct > 0 && <div className="bg-absent h-full" style={{ width: `${aPct}%` }} />}
      {ePct > 0 && <div className="bg-leave h-full" style={{ width: `${ePct}%` }} />}
    </div>
  );
};

/**
 * Accessible StatusBadge — ALWAYS shows both an icon and a clear word, never color alone.
 */
export const StatusBadge: React.FC<{ status: string; label?: string }> = ({ status, label }) => {
  const { t } = useLanguage();
  const key = status.toLowerCase();
  const displayLabel = label ?? (t.status as Record<string, string>)[key] ?? status;

  const isLiveBadge = key === 'live' || key === 'open';

  const config: Record<string, { bg: string; icon: ReactNode }> = {
    present: {
      bg: 'bg-present-soft text-present-ink border-present/30',
      icon: <CheckCircle2 className="w-4 h-4 shrink-0 text-present" aria-hidden="true" />,
    },
    approved: {
      bg: 'bg-present-soft text-present-ink border-present/30',
      icon: <CheckCircle2 className="w-4 h-4 shrink-0 text-present" aria-hidden="true" />,
    },
    active: {
      bg: 'bg-present-soft text-present-ink border-present/30',
      icon: <CheckCircle2 className="w-4 h-4 shrink-0 text-present" aria-hidden="true" />,
    },
    submitted: {
      bg: 'bg-present-soft text-present-ink border-present/30',
      icon: <CheckCircle2 className="w-4 h-4 shrink-0 text-present" aria-hidden="true" />,
    },
    late: {
      bg: 'bg-late-soft text-late-ink border-late/30',
      icon: <Clock className="w-4 h-4 shrink-0 text-late" aria-hidden="true" />,
    },
    pending: {
      bg: 'bg-late-soft text-late-ink border-late/30',
      icon: <Clock className="w-4 h-4 shrink-0 text-late" aria-hidden="true" />,
    },
    draft: {
      bg: 'bg-surface-subtle text-ink-muted border-line-strong',
      icon: <FileText className="w-4 h-4 shrink-0 text-ink-muted" aria-hidden="true" />,
    },
    open: {
      bg: 'bg-lime text-lime-ink border-lime-border',
      icon: <Radio className="w-3.5 h-3.5 shrink-0 text-lime-ink" aria-hidden="true" />,
    },
    live: {
      bg: 'bg-lime text-lime-ink border-lime-border',
      icon: <Radio className="w-3.5 h-3.5 shrink-0 text-lime-ink" aria-hidden="true" />,
    },
    absent: {
      bg: 'bg-absent-soft text-absent-ink border-absent/30',
      icon: <XCircle className="w-4 h-4 shrink-0 text-absent" aria-hidden="true" />,
    },
    rejected: {
      bg: 'bg-absent-soft text-absent-ink border-absent/30',
      icon: <XCircle className="w-4 h-4 shrink-0 text-absent" aria-hidden="true" />,
    },
    inactive: {
      bg: 'bg-absent-soft text-absent-ink border-absent/30',
      icon: <Ban className="w-4 h-4 shrink-0 text-absent" aria-hidden="true" />,
    },
    cancelled: {
      bg: 'bg-absent-soft text-absent-ink border-absent/30',
      icon: <Ban className="w-4 h-4 shrink-0 text-absent" aria-hidden="true" />,
    },
    leave: {
      bg: 'bg-leave-soft text-leave-ink border-leave/30',
      icon: <FileText className="w-4 h-4 shrink-0 text-leave" aria-hidden="true" />,
    },
    archived: {
      bg: 'bg-surface-subtle text-ink-muted border-line',
      icon: <Archive className="w-4 h-4 shrink-0 text-ink-muted" aria-hidden="true" />,
    },
  };

  const entry = config[key] ?? config.draft;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[13px] font-bold leading-snug whitespace-nowrap ${entry.bg}`}
    >
      {isLiveBadge && (
        <span
          aria-hidden="true"
          className="relative inline-block w-2 h-2 rounded-full bg-lime-ink text-lime-ink rc-live-beacon shrink-0"
        />
      )}
      {entry.icon}
      <span>{displayLabel}</span>
    </span>
  );
};

export interface RollStripEntry {
  id: string;
  label?: string;
  status?: AttendanceStatus | 'unmarked';
}

export const RollStrip: React.FC<{
  entries: RollStripEntry[];
  compact?: boolean;
  showLegend?: boolean;
  recentId?: string | null;
  onSelectEntry?: (id: string) => void;
  inverted?: boolean;
  className?: string;
}> = ({
  entries,
  compact = false,
  showLegend = false,
  recentId = null,
  onSelectEntry,
  inverted = false,
  className = '',
}) => {
  const { t } = useLanguage();
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const counts = entries.reduce(
    (acc, item) => {
      const s = item.status ?? 'unmarked';
      acc[s]++;
      return acc;
    },
    { present: 0, late: 0, absent: 0, leave: 0, unmarked: 0 }
  );

  const markedTotal = entries.length - counts.unmarked;

  const blockStyle: Record<AttendanceStatus | 'unmarked', string> = {
    present: 'bg-present border-present',
    late: 'bg-late border-late',
    absent: 'bg-absent border-absent',
    leave: 'bg-leave border-leave',
    unmarked: inverted
      ? 'bg-white/20 border-white/25'
      : 'bg-unmarked border-line-strong/60',
  };

  const groupSize = entries.length > 25 ? 5 : entries.length;
  const groups: RollStripEntry[][] = [];
  for (let i = 0; i < entries.length; i += Math.max(1, groupSize)) {
    groups.push(entries.slice(i, i + Math.max(1, groupSize)));
  }

  const hoveredEntry = hoveredId ? entries.find((e) => e.id === hoveredId) ?? null : null;
  const ariaSummary = `${t.rollStrip.label}: ${counts.present} ${t.status.present}, ${counts.late} ${t.status.late}, ${counts.absent} ${t.status.absent}, ${counts.leave} ${t.status.leave}, ${counts.unmarked} ${t.status.unmarked} (${entries.length} ${t.rollStrip.students})`;

  if (entries.length === 0) {
    return (
      <p className={`text-[14px] ${inverted ? 'text-bar-muted' : 'text-ink-muted'} ${className}`}>
        {t.rollStrip.emptyRoster}
      </p>
    );
  }

  return (
    <div className={`rc-bulbs space-y-2 ${className}`}>
      <div
        role={onSelectEntry ? 'group' : 'img'}
        aria-label={ariaSummary}
        className={`flex flex-wrap items-center ${compact ? 'gap-x-1.5 gap-y-1' : 'gap-x-2.5 gap-y-1.5'}`}
        onMouseLeave={() => setHoveredId(null)}
      >
        {groups.map((group, gIdx) => (
          <div key={gIdx} className={`flex flex-wrap items-center ${compact ? 'gap-0.5' : 'gap-1'}`}>
            {group.map((entry) => {
              const st = entry.status ?? 'unmarked';
              const isRecent = recentId !== null && recentId === entry.id;
              const tooltipText = entry.label ? `${entry.label} — ${t.status[st]}` : t.status[st];
              const sizeClass = compact ? 'w-2.5 h-2.5 rounded-[3px]' : 'w-4 h-4 rounded-[5px]';

              if (onSelectEntry) {
                return (
                  <button
                    key={entry.id}
                    type="button"
                    title={tooltipText}
                    aria-label={tooltipText}
                    onMouseEnter={() => setHoveredId(entry.id)}
                    onFocus={() => setHoveredId(entry.id)}
                    onBlur={() => setHoveredId((cur) => (cur === entry.id ? null : cur))}
                    onClick={() => onSelectEntry(entry.id)}
                    className={`inline-block border transition-transform duration-150 hover:scale-125 focus-visible:scale-125 cursor-pointer ${sizeClass} ${blockStyle[st]} ${
                      isRecent ? 'rc-animate-mark' : ''
                    }`}
                  />
                );
              }

              return (
                <span
                  key={entry.id}
                  title={tooltipText}
                  onMouseEnter={() => setHoveredId(entry.id)}
                  className={`inline-block border transition-transform duration-150 hover:scale-110 ${sizeClass} ${blockStyle[st]} ${
                    isRecent ? 'rc-animate-mark' : ''
                  }`}
                />
              );
            })}
          </div>
        ))}
      </div>

      {!compact && hoveredEntry && (
        <div
          className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-[13px] font-semibold border ${
            inverted
              ? 'bg-white/10 text-bar-ink border-white/20'
              : 'bg-surface-subtle text-ink border-line'
          }`}
        >
          <span
            aria-hidden="true"
            className={`w-2.5 h-2.5 rounded-[3px] border ${blockStyle[hoveredEntry.status ?? 'unmarked']}`}
          />
          <span>{hoveredEntry.label || hoveredEntry.id}</span>
          <span className={inverted ? 'text-bar-muted' : 'text-ink-muted'}>
            · {t.status[hoveredEntry.status ?? 'unmarked']}
          </span>
        </div>
      )}

      {showLegend && (
        <div
          className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] tabular-nums ${
            inverted ? 'text-bar-muted' : 'text-ink-muted'
          }`}
        >
          <span className={`font-semibold ${inverted ? 'text-bar-ink' : 'text-ink'}`}>
            {markedTotal}/{entries.length} {t.rollStrip.markedSummary}
          </span>
          <span className={`inline-flex items-center gap-1 font-medium ${inverted ? 'text-lime' : 'text-present-ink'}`}>
            <CheckCircle2 className={`w-3.5 h-3.5 ${inverted ? 'text-lime' : 'text-present'}`} aria-hidden="true" />
            {t.status.present}: {counts.present}
          </span>
          <span className={`inline-flex items-center gap-1 font-medium ${inverted ? 'text-bar-ink' : 'text-late-ink'}`}>
            <Clock className="w-3.5 h-3.5 text-late" aria-hidden="true" />
            {t.status.late}: {counts.late}
          </span>
          <span className={`inline-flex items-center gap-1 font-medium ${inverted ? 'text-bar-ink' : 'text-absent-ink'}`}>
            <XCircle className="w-3.5 h-3.5 text-absent" aria-hidden="true" />
            {t.status.absent}: {counts.absent}
          </span>
          {counts.leave > 0 && (
            <span className={`inline-flex items-center gap-1 font-medium ${inverted ? 'text-bar-ink' : 'text-leave-ink'}`}>
              <FileText className="w-3.5 h-3.5 text-leave" aria-hidden="true" />
              {t.status.leave}: {counts.leave}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
