import React, { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { AttendanceRecord, AttendanceSession } from '../../types/models';
import { BentoCard, EmptyState } from '../ui/DesignSystem';

interface TrendBar {
  sessionId: string;
  label: string;
  sublabel: string;
  present: number;
  late: number;
  absent: number;
  leave: number;
  total: number;
  rate: number | null;
}

export const AttendanceTrendChart: React.FC<{
  sessions: AttendanceSession[];
  records: AttendanceRecord[];
  maxBars?: number;
}> = ({ sessions, records, maxBars = 7 }) => {
  const { t } = useLanguage();
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const bars = useMemo<TrendBar[]>(() => {
    const sorted = [...sessions]
      .filter((s) => s.status === 'submitted' || s.status === 'open')
      .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`))
      .slice(-maxBars);

    return sorted.map((sess) => {
      let present = 0;
      let late = 0;
      let absent = 0;
      let leave = 0;
      for (const r of records) {
        if (r.sessionId !== sess.id) continue;
        if (r.status === 'present') present++;
        else if (r.status === 'late') late++;
        else if (r.status === 'absent') absent++;
        else if (r.status === 'leave') leave++;
      }
      const total = present + late + absent + leave;
      const countable = present + late + absent;
      const rate = countable === 0 ? null : Math.round(((present + late) / countable) * 100);
      return {
        sessionId: sess.id,
        label: sess.date.slice(5),
        sublabel: sess.className.split(' ')[0] || sess.className,
        present,
        late,
        absent,
        leave,
        total,
        rate,
      };
    });
  }, [maxBars, records, sessions]);

  const activeBar = hoveredId ? bars.find((b) => b.sessionId === hoveredId) ?? null : null;

  return (
    <BentoCard className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-[17px] font-bold text-ink">{t.extras.trendChartTitle}</h3>
          <p className="text-[14px] text-ink-muted">{t.extras.trendChartSubtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-medium text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[3px] bg-present" aria-hidden="true" />
            {t.status.present}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[3px] bg-late" aria-hidden="true" />
            {t.status.late}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[3px] bg-absent" aria-hidden="true" />
            {t.status.absent}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[3px] bg-leave" aria-hidden="true" />
            {t.status.leave}
          </span>
        </div>
      </div>

      {bars.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="w-6 h-6" />}
          title={t.extras.trendChartTitle}
          description={t.extras.noTrendData}
        />
      ) : (
        <div className="space-y-3">
          <div className="relative h-[196px] pt-6 pb-8 px-1">
            {/* Subtle horizontal reference lines */}
            <div className="absolute inset-x-0 top-6 bottom-8 flex flex-col justify-between pointer-events-none">
              {[100, 50, 0].map((pct) => (
                <div key={pct} className="w-full border-t border-dashed border-line flex items-center">
                  <span className="text-[11px] font-semibold text-ink-muted tabular-nums -mt-4 bg-surface pr-1">
                    {pct}%
                  </span>
                </div>
              ))}
            </div>

            <div className="relative z-10 h-full pl-9 flex items-end justify-around gap-2 sm:gap-4">
              {bars.map((bar) => {
                const denom = bar.total || 1;
                const pH = (bar.present / denom) * 100;
                const lH = (bar.late / denom) * 100;
                const aH = (bar.absent / denom) * 100;
                const eH = (bar.leave / denom) * 100;
                const isHovered = hoveredId === bar.sessionId;
                return (
                  <button
                    key={bar.sessionId}
                    type="button"
                    onMouseEnter={() => setHoveredId(bar.sessionId)}
                    onMouseLeave={() => setHoveredId((cur) => (cur === bar.sessionId ? null : cur))}
                    onFocus={() => setHoveredId(bar.sessionId)}
                    onBlur={() => setHoveredId((cur) => (cur === bar.sessionId ? null : cur))}
                    aria-label={`${bar.sublabel} ${bar.label}: ${bar.rate !== null ? `${bar.rate}%` : '—'}`}
                    className="flex-1 max-w-[68px] h-full flex flex-col items-center justify-end gap-1.5 group cursor-pointer focus:outline-none"
                  >
                    <span className="text-[12px] font-bold text-ink tabular-nums leading-none">
                      {bar.rate !== null ? `${bar.rate}%` : '—'}
                    </span>
                    <div
                      className={`w-full flex-1 flex flex-col justify-end rounded-[10px] overflow-hidden bg-surface-subtle border transition-all duration-150 ${
                        isHovered ? 'border-violet scale-[1.03]' : 'border-line'
                      }`}
                    >
                      {eH > 0 && <div className="w-full bg-leave" style={{ height: `${eH}%` }} />}
                      {aH > 0 && <div className="w-full bg-absent" style={{ height: `${aH}%` }} />}
                      {lH > 0 && <div className="w-full bg-late" style={{ height: `${lH}%` }} />}
                      {pH > 0 && <div className="w-full bg-present" style={{ height: `${pH}%` }} />}
                    </div>
                    <div className="text-center leading-tight">
                      <span className="block text-[12px] font-bold text-ink tabular-nums">{bar.sublabel}</span>
                      <span className="block text-[11px] text-ink-muted tabular-nums">{bar.label}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {activeBar && (
            <div className="rc-animate-confirm flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-[12px] bg-surface-subtle border border-line text-[14px] tabular-nums">
              <span className="font-bold text-ink">
                {activeBar.sublabel} · {activeBar.label}
              </span>
              <span className="text-ink-muted">
                {t.status.present}: <strong className="text-present-ink">{activeBar.present}</strong> ·{' '}
                {t.status.late}: <strong className="text-late-ink">{activeBar.late}</strong> ·{' '}
                {t.status.absent}: <strong className="text-absent-ink">{activeBar.absent}</strong>
                {activeBar.leave > 0 && (
                  <>
                    {' '}
                    · {t.status.leave}: <strong className="text-leave-ink">{activeBar.leave}</strong>
                  </>
                )}
              </span>
            </div>
          )}
        </div>
      )}
    </BentoCard>
  );
};
