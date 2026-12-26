import React from 'react';
import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  FileCheck2,
  QrCode,
  TrendingDown,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { NavTab, TimetableEntry } from '../../types/models';
import {
  BentoCard,
  Button,
  EmptyState,
  RingGauge,
  StatusBadge,
} from '../ui/DesignSystem';

export interface SubjectRateRow {
  classId: string;
  subjectName: string;
  className: string;
  attended: number;
  countable: number;
  leave: number;
  rate: number | null;
}

export interface StudentOverallSummary {
  present: number;
  late: number;
  absent: number;
  leave: number;
  countable: number;
  rate: number | null;
}

export const StudentDashboard: React.FC<{
  threshold: number;
  studentOverall: StudentOverallSummary;
  studentNextClass: TimetableEntry | null;
  studentSubjectRates: SubjectRateRow[];
  onNavigate: (tab: NavTab, sessionId?: string) => void;
}> = ({ threshold, studentOverall, studentNextClass, studentSubjectRates, onNavigate }) => {
  const { t } = useLanguage();

  const computeMissBuffer = (attended: number, countable: number) => {
    if (countable < 3 || threshold <= 0 || threshold >= 100) return null;
    const canMiss = Math.floor((100 * attended - threshold * countable) / threshold);
    if (canMiss > 0) {
      return {
        kind: 'safe' as const,
        count: canMiss,
        label:
          canMiss === 1
            ? t.dashboard.canMissOne
            : t.dashboard.canMissMany.replace('{n}', String(canMiss)),
      };
    }
    if (canMiss === 0) {
      return {
        kind: 'zero' as const,
        count: 0,
        label: t.dashboard.canMissZero.replace('{threshold}', String(threshold)),
      };
    }
    const needed = Math.ceil((threshold * countable - 100 * attended) / (100 - threshold));
    return {
      kind: 'recover' as const,
      count: needed,
      label:
        needed === 1
          ? t.dashboard.recoverOne.replace('{threshold}', String(threshold))
          : t.dashboard.recoverMany
              .replace('{threshold}', String(threshold))
              .replace('{n}', String(needed)),
    };
  };

  // Pick the most urgent subject (lowest rate / recovery needed) to spotlight first; fall back to overall
  const overallAttended = studentOverall.present + studentOverall.late;
  const urgentSubject = studentSubjectRates.find((s) => {
    const info = computeMissBuffer(s.attended, s.countable);
    return info?.kind === 'recover';
  });
  const heroBuffer = urgentSubject
    ? {
        subject: urgentSubject.subjectName,
        info: computeMissBuffer(urgentSubject.attended, urgentSubject.countable),
      }
    : {
        subject: t.dashboard.studentOverallRingTitle,
        info: computeMissBuffer(overallAttended, studentOverall.countable),
      };
  const isHeroUrgent = heroBuffer.info?.kind === 'recover';

  const renderMissBuffer = (attended: number, countable: number) => {
    const info = computeMissBuffer(attended, countable);
    if (!info) return null;
    if (info.kind === 'safe') {
      return (
        <p className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-present-ink">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-present" aria-hidden="true" />
          <span>{info.label}</span>
        </p>
      );
    }
    if (info.kind === 'zero') {
      return (
        <p className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-late-ink">
          <AlertTriangle className="w-4 h-4 shrink-0 text-late" aria-hidden="true" />
          <span>{info.label}</span>
        </p>
      );
    }
    return (
      <p className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-absent-ink">
        <TrendingDown className="w-4 h-4 shrink-0 text-absent" aria-hidden="true" />
        <span>{info.label}</span>
      </p>
    );
  };

  return (
    <div className="space-y-6">
      <div className="grid lg:grid-cols-12 gap-5 items-stretch">
        {/* Solid Color-Block Hero: Miss Buffer / Classes to Recover FIRST, then Scan to check in */}
        <div
          className={`lg:col-span-7 p-6 rounded-[20px] flex flex-col justify-between gap-6 rc-shadow-card ${
            isHeroUrgent
              ? 'bg-absent-soft text-absent-ink border border-absent/35'
              : 'bg-violet text-white'
          }`}
        >
          <div className="space-y-2.5">
            <p
              className={`text-[13px] font-bold ${
                isHeroUrgent ? 'text-absent-ink' : 'text-white/80'
              }`}
            >
              {t.dashboard.missBufferHeroLabel} · {heroBuffer.subject}
            </p>
            {heroBuffer.info ? (
              <h2
                className={`font-display text-[26px] sm:text-[32px] font-extrabold leading-tight ${
                  isHeroUrgent ? 'text-ink' : 'text-white'
                }`}
              >
                {heroBuffer.info.label}
              </h2>
            ) : (
              <h2
                className={`font-display text-[26px] sm:text-[32px] font-extrabold leading-tight ${
                  isHeroUrgent ? 'text-ink' : 'text-white'
                }`}
              >
                {t.dashboard.missBufferBuilding.replace('{count}', String(studentOverall.countable))}
              </h2>
            )}
            <p
              className={`text-[15px] max-w-xl leading-relaxed ${
                isHeroUrgent ? 'text-ink-muted' : 'text-white/85'
              }`}
            >
              {studentNextClass
                ? `${t.dashboard.upcomingClassToday}: ${studentNextClass.className} · ${studentNextClass.startTime}–${studentNextClass.endTime} · ${t.common.room} ${studentNextClass.roomCode}`
                : t.dashboard.noUpcomingToday}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant={isHeroUrgent ? 'primary' : 'lime'}
              size="lg"
              onClick={() => onNavigate('checkin')}
              className="min-h-[52px] w-full sm:w-auto text-[16px] px-7"
            >
              <QrCode className="w-5 h-5" />
              <span>{t.dashboard.scanToCheckIn}</span>
            </Button>
            <button
              type="button"
              onClick={() => onNavigate('leave')}
              className={`min-h-[44px] px-3 inline-flex items-center gap-1.5 text-[14px] font-semibold underline underline-offset-4 cursor-pointer ${
                isHeroUrgent ? 'text-ink hover:text-violet-ink' : 'text-white/90 hover:text-white'
              }`}
            >
              <FileCheck2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.leave.newRequest}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('timetable')}
              className={`min-h-[44px] px-3 inline-flex items-center gap-1.5 text-[14px] font-semibold underline underline-offset-4 cursor-pointer ${
                isHeroUrgent ? 'text-ink hover:text-violet-ink' : 'text-white/90 hover:text-white'
              }`}
            >
              <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.dashboard.viewTimetable}</span>
            </button>
          </div>
        </div>

        {/* Overall Attendance Summary (clean hairline rows, no nested boxes) */}
        <BentoCard className="lg:col-span-5 p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-[19px] font-bold text-ink">
                {t.dashboard.studentOverallRingTitle}
              </h2>
              <p className="text-[13px] text-ink-muted tabular-nums">
                {t.checkin.requiredThreshold}: {threshold}%
              </p>
            </div>
            {studentOverall.rate !== null && (
              <StatusBadge
                status={studentOverall.rate >= threshold ? 'present' : 'absent'}
                label={
                  studentOverall.rate >= threshold
                    ? t.dashboard.onTrackBadge
                    : t.dashboard.belowThresholdBadge
                }
              />
            )}
          </div>

          <div className="flex items-center gap-5 py-1">
            <RingGauge
              value={studentOverall.rate}
              size={118}
              strokeWidth={11}
              tone={
                studentOverall.rate === null
                  ? 'violet'
                  : studentOverall.rate < threshold
                    ? 'absent'
                    : 'present'
              }
              sublabel={`${overallAttended}/${studentOverall.countable}`}
            />
            <dl className="flex-1 divide-y divide-line text-[14px]">
              <div className="py-1.5 flex items-center justify-between gap-2">
                <dt className="font-medium text-ink-muted">{t.status.present}</dt>
                <dd className="font-display text-[19px] font-extrabold text-present-ink tabular-nums">
                  {studentOverall.present}
                </dd>
              </div>
              <div className="py-1.5 flex items-center justify-between gap-2">
                <dt className="font-medium text-ink-muted">{t.status.late}</dt>
                <dd className="font-display text-[19px] font-extrabold text-late-ink tabular-nums">
                  {studentOverall.late}
                </dd>
              </div>
              <div className="py-1.5 flex items-center justify-between gap-2">
                <dt className="font-medium text-ink-muted">{t.status.absent}</dt>
                <dd className="font-display text-[19px] font-extrabold text-absent-ink tabular-nums">
                  {studentOverall.absent}
                </dd>
              </div>
              <div className="py-1.5 flex items-center justify-between gap-2">
                <dt className="font-medium text-ink-muted">{t.status.leave}</dt>
                <dd className="font-display text-[19px] font-extrabold text-leave-ink tabular-nums">
                  {studentOverall.leave}
                </dd>
              </div>
            </dl>
          </div>
        </BentoCard>
      </div>

      {/* Attendance Per Subject + Miss Buffer (clean hairline rows instead of nested cards) */}
      <BentoCard className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-[20px] font-bold text-ink">
            {t.dashboard.attendanceBySubject}
          </h2>
          <span className="text-[14px] font-semibold text-ink-muted tabular-nums">
            {t.checkin.requiredThreshold}: {threshold}%
          </span>
        </div>

        {studentSubjectRates.length === 0 ? (
          <EmptyState
            title={t.dashboard.noSubjectsTitle}
            description={t.dashboard.noSubjectsDesc}
            action={
              <Button variant="secondary" onClick={() => onNavigate('checkin')}>
                <QrCode className="w-4 h-4" />
                <span>{t.dashboard.scanToCheckIn}</span>
              </Button>
            }
          />
        ) : (
          <div className="divide-y divide-line">
            {studentSubjectRates.map((s) => {
              const isBelow = s.rate !== null && s.rate < threshold;
              return (
                <div key={s.classId} className="py-4 first:pt-1 last:pb-1 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-display font-bold text-[17px] text-ink leading-snug">
                        {s.subjectName}
                      </p>
                      {s.className !== s.subjectName && (
                        <p className="text-[13px] text-ink-muted">{s.className}</p>
                      )}
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <span
                        className={`font-display text-[22px] font-extrabold ${
                          s.rate === null
                            ? 'text-ink-muted'
                            : isBelow
                              ? 'text-absent-ink'
                              : 'text-present-ink'
                        }`}
                      >
                        {s.rate !== null ? `${s.rate}%` : '—'}
                      </span>
                      <span className="block text-[13px] text-ink-muted">
                        {s.attended}/{s.countable}
                      </span>
                    </div>
                  </div>

                  <div className="h-2 rounded-full bg-surface-subtle overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        s.rate === null ? 'bg-unmarked' : isBelow ? 'bg-absent' : 'bg-present'
                      }`}
                      style={{ width: `${s.rate ?? 0}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {renderMissBuffer(s.attended, s.countable)}
                    {s.leave > 0 && (
                      <span className="text-[13px] font-medium text-leave-ink tabular-nums">
                        {s.leave} {t.dashboard.approvedLeaveNote}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </BentoCard>
    </div>
  );
};
