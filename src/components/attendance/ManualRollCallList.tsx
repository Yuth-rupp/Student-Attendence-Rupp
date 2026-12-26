import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCheck,
  CheckCircle2,
  Clock,
  FileText,
  HelpCircle,
  Save,
  Search,
  Users,
  XCircle,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { AttendanceRecord, AttendanceSession, AttendanceStatus } from '../../types/models';
import {
  AvatarChip,
  BentoCard,
  Button,
  EmptyState,
  Input,
  RollStrip,
  type RollStripEntry,
  SegmentedControl,
} from '../ui/DesignSystem';

export interface RosterStudent {
  studentUid: string;
  studentEmail: string;
  studentName: string;
  studentCode: string;
}

type FilterStatus = 'all' | AttendanceStatus | 'unmarked';

export const ManualRollCallList: React.FC<{
  session: AttendanceSession;
  roster: RosterStudent[];
  sessionRecords: AttendanceRecord[];
  marks: Record<string, AttendanceStatus>;
  correctionReasons: Record<string, string>;
  liveCounts: { present: number; late: number; absent: number; leave: number; unmarked: number };
  rollStripEntries: RollStripEntry[];
  recentMarkedEmail: string | null;
  highlightedEmail: string | null;
  activeRowEmail?: string | null;
  canEditDraft: boolean;
  isMonitor: boolean;
  busy: boolean;
  printedAt?: string;
  onMarkChange: (email: string, status: AttendanceStatus) => void;
  onCorrectionReasonChange: (email: string, reason: string) => void;
  onMarkAllPresent: () => void;
  onSaveLocalDraft: () => void;
  onSaveMonitorDraft: () => void;
  onOpenSubmitConfirm: () => void;
  onSelectStripStudent: (email: string) => void;
  onSelectActiveRow?: (email: string) => void;
  onVisibleEmailsChange?: (emails: string[]) => void;
}> = ({
  session,
  roster,
  sessionRecords,
  marks,
  correctionReasons,
  liveCounts,
  rollStripEntries,
  recentMarkedEmail,
  highlightedEmail,
  activeRowEmail = null,
  canEditDraft,
  isMonitor,
  busy,
  printedAt,
  onMarkChange,
  onCorrectionReasonChange,
  onMarkAllPresent,
  onSaveLocalDraft,
  onSaveMonitorDraft,
  onOpenSubmitConfirm,
  onSelectStripStudent,
  onSelectActiveRow,
  onVisibleEmailsChange,
}) => {
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [showShortcuts, setShowShortcuts] = useState(false);

  const filteredRoster = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roster.filter((st) => {
      const em = st.studentEmail.toLowerCase();
      const curStatus = marks[em] ?? 'unmarked';
      if (statusFilter !== 'all' && curStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        st.studentName.toLowerCase().includes(q) ||
        st.studentCode.toLowerCase().includes(q) ||
        em.includes(q)
      );
    });
  }, [marks, roster, search, statusFilter]);

  useEffect(() => {
    onVisibleEmailsChange?.(filteredRoster.map((s) => s.studentEmail.toLowerCase()));
  }, [filteredRoster, onVisibleEmailsChange]);

  const statusMeta: Record<
    AttendanceStatus,
    { active: string; icon: React.ReactNode; short: string; full: string }
  > = {
    present: {
      active: 'bg-present text-white border-present ring-2 ring-present/35',
      icon: <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />,
      short: t.statusShort.present,
      full: t.status.present,
    },
    late: {
      active: 'bg-late text-white border-late ring-2 ring-late/35',
      icon: <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />,
      short: t.statusShort.late,
      full: t.status.late,
    },
    absent: {
      active: 'bg-absent text-white border-absent ring-2 ring-absent/35',
      icon: <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />,
      short: t.statusShort.absent,
      full: t.status.absent,
    },
    leave: {
      active: 'bg-leave text-white border-leave ring-2 ring-leave/35',
      icon: <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />,
      short: t.statusShort.leave,
      full: t.status.leave,
    },
  };

  return (
    <>
      <BentoCard className="no-print p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.attendance.searchStudentPlaceholder}
              className="w-full min-h-[44px] pl-10 pr-4 rounded-full border border-line-strong bg-surface text-ink text-[15px] placeholder:text-ink-muted/70"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canEditDraft && (
              <button
                type="button"
                onClick={() => setShowShortcuts((prev) => !prev)}
                aria-expanded={showShortcuts}
                className="hidden lg:inline-flex min-h-[38px] items-center gap-1.5 px-3 py-1.5 rounded-full border border-line bg-surface-subtle hover:bg-surface text-[13px] font-semibold text-ink-muted hover:text-ink cursor-pointer transition-colors"
              >
                <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>? {t.shortcuts.toggle}</span>
              </button>
            )}
            {canEditDraft && (
              <Button variant="secondary" size="sm" onClick={onMarkAllPresent} className="rounded-full">
                <CheckCheck className="w-4 h-4" />
                <span>{t.attendance.markAllPresent}</span>
              </Button>
            )}
          </div>
        </div>

        {/* Desktop-only Collapsible Keyboard Shortcuts Legend */}
        {canEditDraft && showShortcuts && (
          <div className="hidden lg:flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 rounded-[14px] bg-violet-soft/60 border border-violet/25 text-[13px] text-ink rc-animate-confirm">
            <span className="font-bold text-violet-ink">{t.shortcuts.title}:</span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded-[6px] bg-surface border border-line font-bold text-[12px]">↑</kbd>
              <kbd className="px-1.5 py-0.5 rounded-[6px] bg-surface border border-line font-bold text-[12px]">↓</kbd>
              <span>{t.shortcuts.navigate}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded-[6px] bg-surface border border-line font-bold text-[12px]">P</kbd>
              <span>{t.shortcuts.present}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded-[6px] bg-surface border border-line font-bold text-[12px]">L</kbd>
              <span>{t.shortcuts.late}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded-[6px] bg-surface border border-line font-bold text-[12px]">A</kbd>
              <span>{t.shortcuts.absent}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded-[6px] bg-surface border border-line font-bold text-[12px]">E</kbd>
              <span>{t.shortcuts.leave}</span>
            </span>
          </div>
        )}

        {/* Status Filter Pills */}
        {roster.length > 0 && (
          <SegmentedControl<FilterStatus>
            ariaLabel={t.common.filter}
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'all', label: t.attendance.filterAll, count: roster.length },
              { value: 'unmarked', label: t.status.unmarked, count: liveCounts.unmarked },
              { value: 'present', label: t.status.present, count: liveCounts.present },
              { value: 'late', label: t.status.late, count: liveCounts.late },
              { value: 'absent', label: t.status.absent, count: liveCounts.absent },
              { value: 'leave', label: t.status.leave, count: liveCounts.leave },
            ]}
          />
        )}

        {roster.length === 0 ? (
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title={t.attendance.noEnrolledStudentsTitle}
            description={t.attendance.noEnrolledStudentsDesc}
          />
        ) : filteredRoster.length === 0 ? (
          <EmptyState
            icon={<Search className="w-6 h-6" />}
            title={t.attendance.noMatchingStudents}
            description={t.attendance.noMatchingStudentsDesc}
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('all');
                }}
              >
                {t.common.clearFilters}
              </Button>
            }
          />
        ) : (
          <div className="divide-y divide-line">
            {filteredRoster.map((st) => {
              const em = st.studentEmail.toLowerCase();
              const existing = sessionRecords.find((r) => r.studentEmail.toLowerCase() === em);
              const currentStatus = marks[em];
              const isHighlighted = highlightedEmail === em;
              const isActiveRow = activeRowEmail === em;
              const needsCorrectionReason =
                session.status === 'submitted' &&
                existing &&
                currentStatus &&
                existing.status !== currentStatus;

              return (
                <div
                  key={em}
                  id={`roll-row-${encodeURIComponent(em)}`}
                  onClick={() => onSelectActiveRow?.(em)}
                  className={`py-3.5 px-2 -mx-2 rounded-[12px] transition-colors space-y-3 ${
                    isHighlighted
                      ? 'bg-violet-soft'
                      : isActiveRow
                        ? 'bg-violet-soft/45'
                        : 'hover:bg-surface-subtle/50'
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <AvatarChip name={st.studentName} seed={em} size="md" />
                      <div className="min-w-0">
                        <p className="font-bold text-[16px] text-ink leading-snug truncate">
                          {st.studentName}{' '}
                          {st.studentCode && (
                            <span className="text-[13px] font-medium text-ink-muted tabular-nums">
                              ({st.studentCode})
                            </span>
                          )}
                        </p>
                        <p className="text-[13px] text-ink-muted truncate tabular-nums">
                          {existing?.method === 'qr'
                            ? `${t.attendance.checkedInViaQr} · ${existing.checkedInAt || ''}`
                            : st.studentEmail}
                        </p>
                      </div>
                    </div>

                    {/* Large One-Thumb 48px+ Status Buttons with clear icon + label + selected ring */}
                    <div
                      className="grid grid-cols-4 gap-2 shrink-0"
                      role="group"
                      aria-label={`${st.studentName} ${t.nav.attendance}`}
                    >
                      {(['present', 'late', 'absent', 'leave'] as AttendanceStatus[]).map((stVal) => {
                        const active = currentStatus === stVal;
                        const meta = statusMeta[stVal];
                        return (
                          <button
                            key={stVal}
                            type="button"
                            disabled={!canEditDraft}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectActiveRow?.(em);
                              onMarkChange(em, stVal);
                            }}
                            aria-pressed={active}
                            aria-label={`${st.studentName}: ${meta.full}`}
                            className={`min-h-[48px] px-2.5 sm:px-3.5 py-2 rounded-[12px] border text-[13px] sm:text-[14px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 active:scale-[0.96] whitespace-nowrap ${
                              active
                                ? meta.active
                                : 'bg-surface border-line-strong text-ink hover:bg-surface-subtle'
                            }`}
                          >
                            {meta.icon}
                            <span className="sm:hidden">{meta.short}</span>
                            <span className="hidden sm:inline">{meta.full}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {needsCorrectionReason && (
                    <Input
                      label={t.attendance.correctionRequired}
                      required
                      placeholder={t.attendance.correctionPlaceholder}
                      value={correctionReasons[em] ?? ''}
                      onChange={(e) => onCorrectionReasonChange(em, e.target.value)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Solid Sticky Submit Bar positioned cleanly above the solid mobile bottom nav */}
        {canEditDraft && roster.length > 0 && (
          <div className="sticky bottom-[76px] lg:bottom-4 z-20 p-4 rounded-[18px] bg-bar-bg text-bar-ink border border-white/15 rc-shadow-float space-y-3">
            <RollStrip
              entries={rollStripEntries}
              compact
              inverted
              recentId={recentMarkedEmail}
              onSelectEntry={onSelectStripStudent}
            />
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] sm:text-[14px] font-semibold tabular-nums">
                <span className="text-lime">
                  {t.status.present}: {liveCounts.present}
                </span>
                <span className="text-bar-ink">
                  {t.status.late}: {liveCounts.late}
                </span>
                <span className="text-bar-ink">
                  {t.status.absent}: {liveCounts.absent}
                </span>
                <span className="text-bar-muted">
                  {t.status.leave}: {liveCounts.leave}
                </span>
                {liveCounts.unmarked > 0 && (
                  <span className="text-bar-muted">
                    {t.status.unmarked}: {liveCounts.unmarked}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={onSaveLocalDraft} disabled={busy}>
                  <Save className="w-4 h-4" />
                  <span>{t.attendance.saveLocalDraft}</span>
                </Button>
                {isMonitor ? (
                  <Button variant="primary" size="sm" disabled={busy} onClick={onSaveMonitorDraft}>
                    {t.attendance.saveDraft}
                  </Button>
                ) : (
                  <Button variant="lime" size="sm" disabled={busy} onClick={onOpenSubmitConfirm}>
                    {session.status === 'submitted'
                      ? t.attendance.saveAuditedCorrections
                      : t.attendance.confirmAndSubmit}
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </BentoCard>

      {/* Clean Printable Official Class Attendance Sheet */}
      <section className="print-only space-y-4">
        <div className="border-b border-black/30 pb-3 space-y-1">
          <h1 className="text-[20px] font-bold">
            {t.appName} — {t.extras.printSummary}
          </h1>
          <p className="text-[13px]">
            <strong>{session.className}</strong> ({session.subjectName}) · {session.date} ·{' '}
            {session.startTime}–{session.endTime}
            {session.roomCode ? ` · ${t.common.room} ${session.roomCode}` : ''}
          </p>
          <p className="text-[12px]">
            {t.admin.lecturerLabel}: {session.lecturerName || '—'} · {t.status.present}:{' '}
            {liveCounts.present} · {t.status.late}: {liveCounts.late} · {t.status.absent}:{' '}
            {liveCounts.absent} · {t.status.leave}: {liveCounts.leave}
            {printedAt ? ` · ${t.extras.printedAt}: ${printedAt}` : ''}
          </p>
        </div>

        <table className="w-full border-collapse text-[12px]">
          <thead>
            <tr>
              <th className="w-8">#</th>
              <th>{t.admin.studentIdLabel}</th>
              <th>{t.reports.colStudent}</th>
              <th>{t.reports.colMethod}</th>
              <th>{t.reports.colStatus}</th>
              <th>{t.common.reason}</th>
            </tr>
          </thead>
          <tbody>
            {roster.map((st, idx) => {
              const em = st.studentEmail.toLowerCase();
              const existing = sessionRecords.find((r) => r.studentEmail.toLowerCase() === em);
              const statusKey = marks[em] ?? existing?.status ?? 'unmarked';
              return (
                <tr key={em}>
                  <td>{idx + 1}</td>
                  <td>{st.studentCode || '—'}</td>
                  <td>{st.studentName}</td>
                  <td className="uppercase">{existing?.method ?? '—'}</td>
                  <td>{t.status[statusKey]}</td>
                  <td>{correctionReasons[em] || existing?.correctionReason || ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="pt-8 grid grid-cols-2 gap-12 text-[12px]">
          <div className="border-t border-black/50 pt-2">{t.extras.lecturerSignature}</div>
          <div className="border-t border-black/50 pt-2">{t.extras.dateSignature}</div>
        </div>
      </section>
    </>
  );
};
