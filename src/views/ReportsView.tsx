import React, { useMemo, useState } from 'react';
import { BarChart3, CheckCircle2, Clock, Download, FileText, Printer, RotateCcw, Search, XCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import { downloadSafeCsv } from '../lib/api';
import {
  BentoCard,
  Button,
  EmptyState,
  ErrorBanner,
  Input,
  LoadingSkeleton,
  PaginationBar,
  PartialDataBanner,
  RingGauge,
  Select,
  StatusBadge,
  useToast,
} from '../components/ui/DesignSystem';
import { AttendanceTrendChart } from '../components/dashboard/AttendanceTrendChart';

const PAGE_SIZE = 15;

export const ReportsView: React.FC = () => {
  const { profile, isDemoMode } = useAuth();
  const {
    data,
    loading,
    error,
    partialFlags,
    loadingMore,
    loadMore,
    selectedSemesterId,
    setSelectedSemesterId,
    refresh,
    serverTime,
  } = useData();
  const { t } = useLanguage();
  const { pushToast } = useToast();

  const [classId, setClassId] = useState('all');
  const [studentQuery, setStudentQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const hasFilters =
    selectedSemesterId !== 'all' ||
    classId !== 'all' ||
    studentQuery.trim() !== '' ||
    fromDate !== '' ||
    toDate !== '';

  const resetFilters = () => {
    setSelectedSemesterId('all');
    setClassId('all');
    setStudentQuery('');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const classSemesterMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of data.classes) {
      map.set(c.id, c.semesterId);
    }
    return map;
  }, [data.classes]);

  const filtered = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return data.records.filter((r) => {
      if (selectedSemesterId !== 'all') {
        const semId = classSemesterMap.get(r.classId);
        if (semId && semId !== selectedSemesterId) return false;
      }
      if (classId !== 'all' && r.classId !== classId) return false;
      if (fromDate && r.date < fromDate) return false;
      if (toDate && r.date > toDate) return false;
      if (
        q &&
        !r.studentName.toLowerCase().includes(q) &&
        !r.studentEmail.toLowerCase().includes(q) &&
        !(r.studentCode ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [classId, classSemesterMap, data.records, fromDate, selectedSemesterId, studentQuery, toDate]);

  // Exclude approved leave from attendance rate denominator so excused leave is never penalized
  const summary = useMemo(() => {
    const present = filtered.filter((r) => r.status === 'present').length;
    const late = filtered.filter((r) => r.status === 'late').length;
    const absent = filtered.filter((r) => r.status === 'absent').length;
    const leave = filtered.filter((r) => r.status === 'leave').length;
    const countable = present + late + absent;
    const rate = countable === 0 ? null : Math.round(((present + late) / countable) * 100);
    return { total: filtered.length, countable, present, late, absent, leave, rate };
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  if (!profile || !['admin', 'hod', 'lecturer'].includes(profile.role)) {
    return <ErrorBanner message={t.reports.restrictedError} />;
  }

  const threshold = data.settings.lowAttendanceThreshold;
  const ringTone =
    summary.rate === null
      ? 'violet'
      : summary.rate < threshold
        ? 'absent'
        : 'present';

  const handleExportCsv = async () => {
    setExportError(null);
    setExporting(true);
    try {
      await downloadSafeCsv({
        filename: `attendance-report-${serverTime.date}`,
        headers: ['Date', 'Class', 'Subject', 'StudentCode', 'StudentName', 'StudentEmail', 'Status', 'Method', 'CorrectionReason'],
        rows: filtered.map((r) => ({
          Date: r.date,
          Class: r.className,
          Subject: r.subjectName,
          StudentCode: r.studentCode,
          StudentName: r.studentName,
          StudentEmail: r.studentEmail,
          Status: r.status,
          Method: r.method,
          CorrectionReason: r.correctionReason ?? '',
        })),
        isDemoMode,
      });
      pushToast({
        message: t.reports.exportSuccess.replace('{count}', String(filtered.length)),
        tone: 'success',
      });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="print-only space-y-1 pb-3 border-b border-ink/20">
        <h1 className="text-[20px] font-bold">{t.appName} — {t.reports.title}</h1>
        <p className="text-[12px]">
          {t.extras.printedAt}: {serverTime.date} {serverTime.hm} · {filtered.length} {t.extras.recordsLabel} ·{' '}
          {t.reports.attendanceRate}: {summary.rate !== null ? `${summary.rate}%` : '—'}
        </p>
      </div>

      <BentoCard variant="hero" className="no-print p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-[20px] font-extrabold">{t.reports.title}</h2>
            <p className="text-[14px] text-ink-muted">{t.reports.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasFilters && (
              <Button variant="secondary" size="sm" onClick={resetFilters}>
                <RotateCcw className="w-4 h-4" />
                <span>{t.common.clearFilters}</span>
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="w-4 h-4" />
              <span>{t.extras.printSheet}</span>
            </Button>
            <Button onClick={() => void handleExportCsv()} disabled={exporting || filtered.length === 0}>
              <Download className="w-4 h-4" />
              <span className="tabular-nums">
                {t.common.exportCsv} ({filtered.length})
              </span>
            </Button>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <Select
            label={t.reliability.semesterFilter}
            value={selectedSemesterId}
            onChange={(e) => {
              setSelectedSemesterId(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">{t.reliability.allSemesters}</option>
            {data.semesters.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>

          <Select
            label={t.attendance.classLabel}
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">{t.reports.allClasses}</option>
            {data.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name}
              </option>
            ))}
          </Select>

          <div className="space-y-1.5">
            <label htmlFor="report-student-search" className="block text-[14px] font-semibold text-ink">
              {t.reports.studentLabel}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
              <input
                id="report-student-search"
                type="search"
                value={studentQuery}
                onChange={(e) => {
                  setStudentQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={t.reports.studentPlaceholder}
                className="w-full min-h-[44px] pl-10 pr-3 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] placeholder:text-ink-muted/70"
              />
            </div>
          </div>

          <Input
            label={t.leave.fromDate}
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
          />
          <Input
            label={t.leave.toDate}
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </BentoCard>

      {/* Bento KPI Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <BentoCard variant="hero" className="lg:col-span-4 p-4 sm:p-5 flex items-center gap-4">
          <RingGauge
            value={summary.rate}
            size={96}
            strokeWidth={9}
            tone={ringTone}
            displayText={summary.rate !== null ? `${summary.rate}%` : '—'}
            ariaLabel={`${t.reports.attendanceRate}: ${summary.rate !== null ? `${summary.rate}%` : '—'}`}
          />
          <div className="min-w-0">
            <p className="text-[14px] font-semibold text-ink-muted">{t.reports.attendanceRate}</p>
            <p className="font-display text-[26px] font-extrabold text-ink tabular-nums leading-tight mt-0.5">
              {summary.rate !== null ? `${summary.rate}%` : '—'}
            </p>
            <p className="text-[13px] text-ink-muted mt-1">{t.reports.excludesLeaveNote}</p>
          </div>
        </BentoCard>

        <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <BentoCard className="p-4 flex flex-col justify-between">
            <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-present-ink">
              <CheckCircle2 className="w-4 h-4 text-present shrink-0" aria-hidden="true" />
              {t.status.present}
            </span>
            <p className="font-display text-[30px] font-extrabold text-present-ink tabular-nums mt-2">
              {summary.present}
            </p>
          </BentoCard>
          <BentoCard className="p-4 flex flex-col justify-between">
            <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-late-ink">
              <Clock className="w-4 h-4 text-late shrink-0" aria-hidden="true" />
              {t.status.late}
            </span>
            <p className="font-display text-[30px] font-extrabold text-late-ink tabular-nums mt-2">
              {summary.late}
            </p>
          </BentoCard>
          <BentoCard className="p-4 flex flex-col justify-between">
            <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-absent-ink">
              <XCircle className="w-4 h-4 text-absent shrink-0" aria-hidden="true" />
              {t.status.absent}
            </span>
            <p className="font-display text-[30px] font-extrabold text-absent-ink tabular-nums mt-2">
              {summary.absent}
            </p>
          </BentoCard>
          <BentoCard className="p-4 flex flex-col justify-between">
            <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-leave-ink">
              <FileText className="w-4 h-4 text-leave shrink-0" aria-hidden="true" />
              {t.status.leave}
            </span>
            <p className="font-display text-[30px] font-extrabold text-leave-ink tabular-nums mt-2">
              {summary.leave}
            </p>
          </BentoCard>
        </div>
      </div>

      <div className="no-print">
        <AttendanceTrendChart
          sessions={classId === 'all' ? data.sessions : data.sessions.filter((s) => s.classId === classId)}
          records={filtered}
          maxBars={7}
        />
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {exportError && <ErrorBanner message={exportError} />}
      <PartialDataBanner
        count={data.records.length}
        label={t.extras.recordsLabel}
        hasMore={partialFlags.records}
        loading={Boolean(loadingMore.records)}
        onLoadMore={() => void loadMore('records')}
      />
      <PartialDataBanner
        count={data.sessions.length}
        label={t.nav.attendance}
        hasMore={partialFlags.sessions}
        loading={Boolean(loadingMore.sessions)}
        onLoadMore={() => void loadMore('sessions')}
      />

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : paged.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="w-6 h-6" />}
          title={t.reports.noMatchingTitle}
          description={t.reports.noMatchingDesc}
          action={
            hasFilters ? (
              <Button variant="secondary" size="sm" onClick={resetFilters}>
                <RotateCcw className="w-4 h-4" />
                <span>{t.common.clearFilters}</span>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <BentoCard className="p-4 sm:p-5 space-y-4">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-[15px]">
              <thead>
                <tr className="border-b border-line text-[14px] font-semibold text-ink-muted">
                  <th className="py-3 pr-4">{t.reports.colDate}</th>
                  <th className="py-3 pr-4">{t.reports.colStudent}</th>
                  <th className="py-3 pr-4">{t.reports.colClass}</th>
                  <th className="py-3 pr-4">{t.reports.colMethod}</th>
                  <th className="py-3">{t.reports.colStatus}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {paged.map((r) => (
                  <tr key={r.id} className="hover:bg-surface-subtle/60 transition-colors">
                    <td className="py-3 pr-4 tabular-nums">{r.date}</td>
                    <td className="py-3 pr-4">
                      <span className="font-semibold text-ink">{r.studentName}</span>
                      <span className="block text-[14px] text-ink-muted">{r.studentCode || r.studentEmail}</span>
                    </td>
                    <td className="py-3 pr-4">{r.className}</td>
                    <td className="py-3 pr-4 uppercase text-[14px] font-semibold text-ink-muted">
                      {r.method}
                    </td>
                    <td className="py-3">
                      <StatusBadge status={r.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="md:hidden space-y-3">
            {paged.map((r) => (
              <div key={r.id} className="p-3.5 rounded-[14px] border border-line bg-surface-subtle space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-[15px] text-ink">{r.studentName}</p>
                    <p className="text-[14px] text-ink-muted">{r.className}</p>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
                <p className="text-[14px] text-ink-muted tabular-nums">
                  {r.date} · {r.method.toUpperCase()}
                </p>
              </div>
            ))}
          </div>

          <PaginationBar page={page} totalPages={totalPages} totalItems={filtered.length} onPageChange={setPage} />
        </BentoCard>
      )}
    </div>
  );
};
