import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileCheck2, Plus, XCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import {
  createNotification,
  createSimpleDoc,
  reviewLeaveAtomically,
} from '../lib/firestoreService';
import { getAuthoritativeNow } from '../lib/api';
import type { LeaveRequest, LeaveRequestType } from '../types/models';
import {
  AvatarChip,
  BentoCard,
  Button,
  EmptyState,
  ErrorBanner,
  Input,
  LoadingSkeleton,
  Modal,
  PaginationBar,
  PartialDataBanner,
  SegmentedControl,
  Select,
  StatusBadge,
  Textarea,
  useToast,
} from '../components/ui/DesignSystem';

const PAGE_SIZE = 10;
type LeaveFilter = 'all' | 'pending' | 'approved' | 'rejected';

export const LeaveView: React.FC = () => {
  const { profile, isDemoMode } = useAuth();
  const { data, loading, error, partialFlags, loadingMore, loadMore, refresh, refreshScope, mutateDemo, serverTime } = useData();
  const { t } = useLanguage();
  const { pushToast } = useToast();

  const [statusFilter, setStatusFilter] = useState<LeaveFilter>('all');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Student submit modal
  const [newOpen, setNewOpen] = useState(false);
  const [form, setForm] = useState({
    classId: '',
    type: 'leave' as LeaveRequestType,
    fromDate: serverTime.date,
    toDate: serverTime.date,
    reason: '',
  });

  // Reviewer modal
  const [reviewTarget, setReviewTarget] = useState<LeaveRequest | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'approved' | 'rejected'>('approved');
  const [reviewComment, setReviewComment] = useState('');

  const counts = useMemo(() => {
    const c = { all: data.leaveRequests.length, pending: 0, approved: 0, rejected: 0 };
    for (const r of data.leaveRequests) {
      if (r.status === 'pending') c.pending++;
      else if (r.status === 'approved') c.approved++;
      else if (r.status === 'rejected') c.rejected++;
    }
    return c;
  }, [data.leaveRequests]);

  const filtered = useMemo(() => {
    return data.leaveRequests.filter((r) => (statusFilter === 'all' ? true : r.status === statusFilter));
  }, [data.leaveRequests, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  if (!profile) return null;

  const isStudent = profile.role === 'student';
  const canReview = profile.role === 'admin' || profile.role === 'hod' || profile.role === 'lecturer';

  const filterOptions = [
    { value: 'all' as LeaveFilter, label: t.common.all, count: counts.all },
    { value: 'pending' as LeaveFilter, label: t.status.pending, count: counts.pending },
    { value: 'approved' as LeaveFilter, label: t.status.approved, count: counts.approved },
    { value: 'rejected' as LeaveFilter, label: t.status.rejected, count: counts.rejected },
  ];

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);

    const enrolment = data.enrolments.find((en) => en.classId === form.classId);
    if (!enrolment) {
      setActionError(t.leave.chooseClassError);
      return;
    }
    if (form.toDate < form.fromDate) {
      setActionError(t.leave.dateOrderError);
      return;
    }
    if (form.reason.trim().length < 5) {
      setActionError(t.leave.reasonLengthError);
      return;
    }

    setBusy(true);
    try {
      const payload = {
        studentUid: profile.uid,
        studentEmail: profile.email.toLowerCase(),
        studentName: profile.name,
        studentCode: profile.studentCode ?? '',
        classId: enrolment.classId,
        className: enrolment.className,
        departmentId: enrolment.departmentId,
        lecturerUid: enrolment.lecturerUid,
        type: form.type,
        fromDate: form.fromDate,
        toDate: form.toDate,
        reason: form.reason.trim(),
        status: 'pending' as const,
      };
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          leaveRequests: [
            { id: `lr-${Date.now()}`, ...payload, createdAt: serverTime.iso, updatedAt: serverTime.iso },
            ...prev.leaveRequests,
          ],
        }));
      } else {
        const leaveRequestId = await createSimpleDoc(profile, 'leaveRequests', payload, 'SUBMIT_LEAVE_REQUEST');
        if (enrolment.lecturerUid) {
          try {
            await createNotification(enrolment.lecturerUid, {
              title: t.leave.newRequest,
              body: `${profile.name} (${enrolment.className}: ${form.fromDate} – ${form.toDate})`,
              kind: 'leave_status',
              linkTab: 'leave',
              leaveRequestId,
              classId: enrolment.classId,
              departmentId: enrolment.departmentId,
            });
          } catch {
            pushToast({ message: t.reliability.notificationPartialWarning, tone: 'warning' });
          }
        }
        await refreshScope(['leaveRequests', 'notifications']);
      }
      setNewOpen(false);
      setForm({ classId: '', type: 'leave', fromDate: serverTime.date, toDate: serverTime.date, reason: '' });
      pushToast({ message: t.leave.submittedSuccess, tone: 'success' });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget || reviewComment.trim().length < 2) {
      setActionError(t.leave.reviewerCommentRequired);
      return;
    }
    setActionError(null);
    setBusy(true);
    try {
      const updates = {
        status: reviewDecision,
        reviewerUid: profile.uid,
        reviewerName: profile.name,
        reviewerRole: profile.role,
        reviewerComment: reviewComment.trim(),
        reviewedAt: serverTime.iso,
      };

      // Find all matching sessions in date range to update to 'leave' when approved
      const matchingSessions =
        reviewDecision === 'approved'
          ? data.sessions.filter(
              (s) =>
                s.classId === reviewTarget.classId &&
                s.status !== 'cancelled' &&
                s.date >= reviewTarget.fromDate &&
                s.date <= reviewTarget.toDate
            )
          : [];

      if (isDemoMode) {
        mutateDemo((prev) => {
          const nextRecords = [...prev.records];
          for (const sess of matchingSessions) {
            const recId = `${sess.id}__${reviewTarget.studentEmail.toLowerCase()}`;
            const idx = nextRecords.findIndex((r) => r.id === recId);
            const updatedRec = {
              id: recId,
              sessionId: sess.id,
              classId: sess.classId,
              className: sess.className,
              subjectId: sess.subjectId,
              subjectName: sess.subjectName,
              departmentId: sess.departmentId,
              date: sess.date,
              lecturerUid: sess.lecturerUid,
              substituteUid: sess.substituteUid,
              monitorUid: sess.monitorUid,
              studentUid: reviewTarget.studentUid,
              studentEmail: reviewTarget.studentEmail.toLowerCase(),
              studentName: reviewTarget.studentName,
              studentCode: reviewTarget.studentCode,
              status: 'leave' as const,
              method: 'leave' as const,
              markedByUid: profile.uid,
              correctionReason: `Approved leave: ${reviewComment.trim()}`,
              version: idx >= 0 ? nextRecords[idx].version + 1 : 1,
              updatedAt: serverTime.iso,
            };
            if (idx >= 0) nextRecords[idx] = updatedRec;
            else nextRecords.unshift(updatedRec);
          }

          return {
            ...prev,
            leaveRequests: prev.leaveRequests.map((lr) =>
              lr.id === reviewTarget.id ? { ...lr, ...updates, updatedAt: serverTime.iso } : lr
            ),
            records: nextRecords,
            notifications: [
              {
                id: `notif-${Date.now()}`,
                recipientUid: reviewTarget.studentUid,
                title: `${t.nav.leave}: ${t.status[reviewDecision]}`,
                body: `${reviewTarget.className} (${reviewTarget.fromDate}): ${reviewComment.trim()}`,
                kind: 'leave_status',
                read: false,
                linkTab: 'leave',
                createdAt: serverTime.iso,
              },
              ...prev.notifications,
            ],
          };
        });
      } else {
        const liveEnrolment = data.enrolments.find(
          (en) =>
            en.classId === reviewTarget.classId &&
            en.studentEmail.toLowerCase() === reviewTarget.studentEmail.toLowerCase()
        );
        const existingMap = new Map(data.records.map((r) => [r.id, r]));
        await reviewLeaveAtomically(
          profile,
          reviewTarget,
          reviewDecision,
          reviewComment.trim(),
          matchingSessions,
          liveEnrolment?.studentUid ?? reviewTarget.studentUid,
          existingMap,
          getAuthoritativeNow()
        );

        try {
          await createNotification(reviewTarget.studentUid, {
            title: `${t.nav.leave}: ${t.status[reviewDecision]}`,
            body: `${reviewTarget.className} (${reviewTarget.fromDate}–${reviewTarget.toDate}): ${reviewComment.trim()}`,
            kind: 'leave_status',
            linkTab: 'leave',
            leaveRequestId: reviewTarget.id,
            classId: reviewTarget.classId,
            departmentId: reviewTarget.departmentId,
          });
        } catch {
          pushToast({ message: t.reliability.notificationPartialWarning, tone: 'warning' });
        }

        await refreshScope(['leaveRequests', 'records', 'notifications']);
      }

      pushToast({
        message:
          reviewDecision === 'approved'
            ? t.leave.approvedSuccess.replace('{count}', String(matchingSessions.length))
            : t.leave.rejectedSuccess,
        tone: reviewDecision === 'approved' ? 'success' : 'info',
      });
      setReviewTarget(null);
      setReviewComment('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          options={filterOptions}
          value={statusFilter}
          onChange={(st) => {
            setStatusFilter(st);
            setPage(1);
          }}
          ariaLabel={t.nav.leave}
        />
        {isStudent && (
          <Button
            onClick={() => {
              setForm({
                classId: data.enrolments[0]?.classId ?? '',
                type: 'leave',
                fromDate: serverTime.date,
                toDate: serverTime.date,
                reason: '',
              });
              setNewOpen(true);
            }}
          >
            <Plus className="w-4 h-4" />
            <span>{t.leave.newRequest}</span>
          </Button>
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {actionError && <ErrorBanner message={actionError} />}
      <PartialDataBanner
        count={data.leaveRequests.length}
        label={t.nav.leave}
        hasMore={partialFlags.leaveRequests}
        loading={loadingMore.leaveRequests}
        onLoadMore={() => void loadMore('leaveRequests')}
      />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : paged.length === 0 ? (
        <EmptyState
          icon={<FileCheck2 className="w-6 h-6" />}
          title={t.leave.noRequestsTitle}
          description={isStudent ? t.leave.noRequestsStudentDesc : t.leave.noRequestsStaffDesc}
          action={
            statusFilter !== 'all' ? (
              <Button variant="secondary" size="sm" onClick={() => setStatusFilter('all')}>
                {t.common.clearFilters}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <BentoCard className="p-4 sm:p-5 space-y-4">
          <div className="space-y-3">
            {paged.map((req) => (
              <div
                key={req.id}
                className="p-4 rounded-[16px] border border-line bg-surface space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-3 min-w-0">
                    <AvatarChip name={req.studentName} seed={req.studentEmail} size="md" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[16px] text-ink">{req.studentName}</span>
                        {req.studentCode && (
                          <span className="text-[14px] text-ink-muted tabular-nums">({req.studentCode})</span>
                        )}
                        <span className="px-2.5 py-0.5 rounded-full bg-violet-soft text-violet-ink text-[13px] font-bold">
                          {req.type === 'leave' ? t.leave.typeLeave : t.leave.typePermission}
                        </span>
                      </div>
                      <p className="text-[14px] text-ink-muted tabular-nums mt-0.5">
                        {req.className} · {req.fromDate} {t.common.to} {req.toDate}
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={req.status} />
                </div>

                <p className="text-[15px] text-ink bg-surface-subtle border border-line p-3 rounded-[12px]">
                  {req.reason}
                </p>

                {req.reviewerComment && (
                  <p className="text-[14px] text-ink-muted">
                    <strong className="text-ink">{req.reviewerName || t.leave.reviewerFallback}:</strong>{' '}
                    {req.reviewerComment}
                  </p>
                )}

                {canReview && req.status === 'pending' && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      variant="success"
                      size="sm"
                      onClick={() => {
                        setReviewTarget(req);
                        setReviewDecision('approved');
                        setReviewComment('');
                      }}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{t.leave.approve}</span>
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        setReviewTarget(req);
                        setReviewDecision('rejected');
                        setReviewComment('');
                      }}
                    >
                      <XCircle className="w-4 h-4" />
                      <span>{t.leave.reject}</span>
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <PaginationBar page={page} totalPages={totalPages} totalItems={filtered.length} onPageChange={setPage} />
        </BentoCard>
      )}

      {/* New Leave Request Modal */}
      <Modal open={newOpen} onClose={() => setNewOpen(false)} title={t.leave.newRequest}>
        <form onSubmit={(e) => void handleSubmitRequest(e)} className="space-y-4">
          <Select
            label={t.attendance.classLabel}
            required
            value={form.classId}
            onChange={(e) => setForm({ ...form, classId: e.target.value })}
          >
            <option value="">{t.leave.selectEnrolledClass}</option>
            {data.enrolments
              .filter((e) => e.active)
              .map((en) => (
                <option key={en.id} value={en.classId}>
                  {en.className} {en.subjectName ? `— ${en.subjectName}` : ''}
                </option>
              ))}
          </Select>

          <Select
            label={t.leave.requestType}
            value={form.type}
            onChange={(e) => setForm({ ...form, type: e.target.value as LeaveRequestType })}
          >
            <option value="leave">{t.leave.typeLeave}</option>
            <option value="permission">{t.leave.typePermission}</option>
          </Select>

          <div className="grid grid-cols-2 gap-3">
            <Input
              label={t.leave.fromDate}
              type="date"
              required
              value={form.fromDate}
              onChange={(e) => setForm({ ...form, fromDate: e.target.value })}
            />
            <Input
              label={t.leave.toDate}
              type="date"
              required
              value={form.toDate}
              onChange={(e) => setForm({ ...form, toDate: e.target.value })}
            />
          </div>

          <Textarea
            label={t.common.reason}
            required
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            placeholder={t.leave.reasonPlaceholder}
          />

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.common.submit}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Review Decision Modal */}
      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={reviewDecision === 'approved' ? t.leave.approveModalTitle : t.leave.rejectModalTitle}
      >
        <form onSubmit={(e) => void handleReviewSubmit(e)} className="space-y-4">
          <p className="text-[15px] text-ink-muted tabular-nums">
            <strong className="text-ink">{reviewTarget?.studentName}</strong> · {reviewTarget?.className} (
            {reviewTarget?.fromDate} {t.common.to} {reviewTarget?.toDate})
          </p>
          {reviewDecision === 'approved' && (
            <p className="text-[14px] text-present-ink font-semibold">
              {t.leave.approveAutoUpdateHint}
            </p>
          )}
          <Textarea
            label={t.leave.reviewerCommentRequired}
            required
            value={reviewComment}
            onChange={(e) => setReviewComment(e.target.value)}
            placeholder={t.leave.reviewerCommentPlaceholder}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setReviewTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant={reviewDecision === 'approved' ? 'success' : 'danger'} disabled={busy}>
              {reviewDecision === 'approved' ? t.leave.approve : t.leave.reject}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
