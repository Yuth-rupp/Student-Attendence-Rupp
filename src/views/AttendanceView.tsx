import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  CloudOff,
  Play,
  Plus,
  Printer,
  QrCode,
  Radio,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { serverTimestamp } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useRotatingQr } from '../hooks/useRotatingQr';
import { getAuthoritativeNow } from '../lib/api';
import {
  clearSessionQr,
  createNotification,
  createSimpleDoc,
  fetchSessionRecordsOnce,
  submitSessionAtomically,
  subscribeToSessionRecords,
  updateSimpleDoc,
} from '../lib/firestoreService';
import {
  runNotificationsSafely,
  type PendingRecordWrite,
  type SaveStatus,
} from '../lib/reliability';
import {
  clearOfflineDraft,
  hasOfflineDraft,
  loadOfflineDraft,
  saveOfflineDraft,
  type LocalDraftMark,
} from '../lib/offlineDrafts';
import type {
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
} from '../types/models';
import {
  BentoCard,
  Button,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  PartialDataBanner,
  RollStrip,
  type RollStripEntry,
  SaveStateIndicator,
  StatusBadge,
  SuccessBanner,
  triggerHaptic,
  useToast,
} from '../components/ui/DesignSystem';
import { SessionPicker } from '../components/attendance/SessionPicker';
import { ManualRollCallList } from '../components/attendance/ManualRollCallList';
import { LiveQrProjectorModal } from '../components/attendance/LiveQrProjectorModal';
import {
  SessionActionsModals,
  type StartSessionFormState,
} from '../components/attendance/SessionActionsModals';

async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy fallback
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export const AttendanceView: React.FC<{ initialSessionId?: string | null }> = ({ initialSessionId }) => {
  const { profile, isDemoMode } = useAuth();
  const { data, loading, error, partialFlags, loadingMore, loadMore, refresh, refreshScope, mutateDemo, serverTime } = useData();
  const { t } = useLanguage();
  const { pushToast } = useToast();
  const isOnline = useOnlineStatus();

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(initialSessionId ?? null);
  const [busy, setBusy] = useState(false);
  const [saveState, setSaveState] = useState<SaveStatus>('idle');
  const [lastSubmitArgs, setLastSubmitArgs] = useState<{ finalizeStatus?: 'draft' | 'submitted'; autoAbsentUnchecked: boolean } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Real-time live session records stream + 10s fallback polling on error
  const [liveSessionRecords, setLiveSessionRecords] = useState<AttendanceRecord[] | null>(null);
  const [liveSyncActive, setLiveSyncActive] = useState(false);
  const [autoRefreshing, setAutoRefreshing] = useState(false);

  // Track already-seen QR check-in IDs per session so only genuinely new scans trigger a toast
  const seenQrIdsRef = useRef<Set<string>>(new Set());
  const seededSessionIdRef = useRef<string | null>(null);

  // Start Session Modal
  const [startOpen, setStartOpen] = useState(false);
  const [startForm, setStartForm] = useState<StartSessionFormState>({
    classId: '',
    date: serverTime.date,
    startTime: serverTime.hm,
    endTime: '10:00',
    isMakeup: false,
    holidayReason: '',
  });

  // Manual marking state: studentEmail -> status
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({});
  const [recentMarkedEmail, setRecentMarkedEmail] = useState<string | null>(null);
  const [highlightedEmail, setHighlightedEmail] = useState<string | null>(null);
  const [activeRowEmail, setActiveRowEmail] = useState<string | null>(null);
  const [visibleEmails, setVisibleEmails] = useState<string[]>([]);
  const [correctionReasons, setCorrectionReasons] = useState<Record<string, string>>({});
  const [offlineDraft, setOfflineDraft] = useState<Record<string, LocalDraftMark>>({});

  // Confirmations & Modals
  const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  const [closeQrConfirmOpen, setCloseQrConfirmOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [subOpen, setSubOpen] = useState(false);
  const [subLecturerUid, setSubLecturerUid] = useState('');

  // Rotating 30s QR Projector Modal toggle
  const [qrOpen, setQrOpen] = useState(false);

  useEffect(() => {
    if (initialSessionId) setSelectedSessionId(initialSessionId);
  }, [initialSessionId]);

  const activeSession = useMemo(
    () => data.sessions.find((s) => s.id === selectedSessionId) ?? null,
    [data.sessions, selectedSessionId]
  );

  // StrictMode-safe 30s rotating QR hook
  const {
    qrDataUrl,
    qrPayloadText,
    qrSecondsLeft,
    refreshQr,
    stopAndClear,
  } = useRotatingQr({
    sessionId: activeSession?.id ?? null,
    active: qrOpen && activeSession?.status === 'open',
    isDemoMode,
    onError: (msg) => setActionError(msg),
  });

  // Subscribe in real time to live open sessions; fall back to 10s polling if stream errors
  useEffect(() => {
    if (!activeSession || !profile || isDemoMode || activeSession.status !== 'open') {
      setLiveSessionRecords(null);
      setLiveSyncActive(false);
      setAutoRefreshing(false);
      return;
    }

    let pollTimer: number | null = null;
    let cancelled = false;

    const startFallbackPolling = () => {
      if (pollTimer !== null || cancelled) return;
      setAutoRefreshing(true);
      const poll = async () => {
        if (cancelled) return;
        try {
          const polled = await fetchSessionRecordsOnce(activeSession, profile);
          if (!cancelled) setLiveSessionRecords(polled);
        } catch {
          // Keep polling silently on transient network glitches
        }
      };
      void poll();
      pollTimer = window.setInterval(() => void poll(), 10_000);
    };

    setLiveSyncActive(true);
    setAutoRefreshing(false);
    const unsubscribe = subscribeToSessionRecords(
      activeSession,
      profile,
      (records) => {
        if (cancelled) return;
        setLiveSessionRecords(records);
        setLiveSyncActive(true);
        if (pollTimer !== null) {
          window.clearInterval(pollTimer);
          pollTimer = null;
          setAutoRefreshing(false);
        }
      },
      () => {
        if (cancelled) return;
        setLiveSyncActive(false);
        startFallbackPolling();
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
      if (pollTimer !== null) window.clearInterval(pollTimer);
      setLiveSyncActive(false);
      setAutoRefreshing(false);
    };
  }, [activeSession, isDemoMode, profile]);

  const sessionRecords = useMemo(() => {
    if (!activeSession) return [];
    if (liveSessionRecords !== null) return liveSessionRecords;
    return data.records.filter((r) => r.sessionId === activeSession.id);
  }, [activeSession, data.records, liveSessionRecords]);

  const roster = useMemo(() => {
    if (!activeSession) return [];
    if (activeSession.roster && activeSession.roster.length > 0) return activeSession.roster;
    return data.enrolments
      .filter((e) => e.classId === activeSession.classId && e.active)
      .map((e) => ({
        studentUid: e.studentUid,
        studentEmail: e.studentEmail,
        studentName: e.studentName,
        studentCode: e.studentCode,
      }));
  }, [activeSession, data.enrolments]);

  // Hydrate marks on session switch & merge incoming offline drafts
  useEffect(() => {
    if (!activeSession) {
      setMarks({});
      setCorrectionReasons({});
      setOfflineDraft({});
      setSaveState('idle');
      setLastSubmitArgs(null);
      setActiveRowEmail(null);
      seededSessionIdRef.current = null;
      seenQrIdsRef.current = new Set();
      return;
    }
    setSaveState('idle');
    setLastSubmitArgs(null);
    const existingDraft = loadOfflineDraft(activeSession.id);
    setOfflineDraft(existingDraft);

    const nextMarks: Record<string, AttendanceStatus> = {};
    const nextReasons: Record<string, string> = {};
    for (const student of roster) {
      const email = student.studentEmail.toLowerCase();
      const rec = sessionRecords.find((r) => r.studentEmail.toLowerCase() === email);
      if (existingDraft[email]) {
        nextMarks[email] = existingDraft[email].status;
        if (existingDraft[email].correctionReason) {
          nextReasons[email] = existingDraft[email].correctionReason!;
        }
      } else if (rec) {
        nextMarks[email] = rec.status;
      }
    }
    setMarks(nextMarks);
    setCorrectionReasons(nextReasons);
    setActiveRowEmail(roster[0]?.studentEmail.toLowerCase() ?? null);
    seededSessionIdRef.current = activeSession.id;
    seenQrIdsRef.current = new Set(sessionRecords.filter((r) => r.method === 'qr').map((r) => r.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSession?.id]);

  // Reflect real-time live check-in records & toast genuinely new QR check-ins
  useEffect(() => {
    if (!activeSession || sessionRecords.length === 0) return;
    setMarks((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const rec of sessionRecords) {
        const em = rec.studentEmail.toLowerCase();
        if (!next[em] || (rec.method === 'qr' && next[em] !== rec.status)) {
          next[em] = rec.status;
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    if (seededSessionIdRef.current === activeSession.id && activeSession.status === 'open') {
      for (const rec of sessionRecords) {
        if (rec.method === 'qr' && !seenQrIdsRef.current.has(rec.id)) {
          seenQrIdsRef.current.add(rec.id);
          pushToast({
            message: t.extras.studentCheckedInToast.replace('{name}', rec.studentName),
            tone: 'success',
          });
        }
      }
    }
  }, [activeSession, pushToast, sessionRecords, t.extras.studentCheckedInToast]);

  const liveCounts = useMemo(() => {
    const counts = { present: 0, late: 0, absent: 0, leave: 0, unmarked: 0 };
    for (const st of roster) {
      const m = marks[st.studentEmail.toLowerCase()];
      if (m) counts[m]++;
      else counts.unmarked++;
    }
    return counts;
  }, [marks, roster]);

  const rollStripEntries = useMemo<RollStripEntry[]>(
    () =>
      roster.map((st) => ({
        id: st.studentEmail.toLowerCase(),
        label: st.studentName,
        status: marks[st.studentEmail.toLowerCase()] ?? 'unmarked',
      })),
    [marks, roster]
  );

  const qrRecentCheckIns = useMemo(
    () =>
      sessionRecords
        .filter((r) => r.method === 'qr')
        .sort((a, b) => (b.checkedInAt || b.updatedAt || '').localeCompare(a.checkedInAt || a.updatedAt || '')),
    [sessionRecords]
  );

  const isMonitor = profile?.role === 'class_monitor';
  const canConfirmSession = Boolean(
    activeSession &&
      profile &&
      (profile.role === 'admin' ||
        (profile.role === 'lecturer' &&
          (activeSession.lecturerUid === profile.uid || activeSession.substituteUid === profile.uid)))
  );
  const canEditDraft = Boolean(
    activeSession &&
      profile &&
      (canConfirmSession ||
        (isMonitor && activeSession.monitorUid === profile.uid && activeSession.status === 'draft'))
  );
  const isPrimaryOwnerOrAdmin = Boolean(
    activeSession && profile && (profile.role === 'admin' || activeSession.lecturerUid === profile.uid)
  );

  const handleJumpToStudent = useCallback((email: string) => {
    setActiveRowEmail(email);
    const el = document.getElementById(`roll-row-${encodeURIComponent(email)}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    setHighlightedEmail(email);
    window.setTimeout(() => {
      setHighlightedEmail((cur) => (cur === email ? null : cur));
    }, 1400);
  }, []);

  const persistOfflineMarks = useCallback(
    (nextMarks: Record<string, AttendanceStatus>, nextReasons: Record<string, string>) => {
      if (!activeSession) return;
      const nowIso = getAuthoritativeNow().iso;
      const draft: Record<string, LocalDraftMark> = {};
      for (const st of roster) {
        const em = st.studentEmail.toLowerCase();
        if (!nextMarks[em]) continue;
        const existingRec = sessionRecords.find((r) => r.studentEmail.toLowerCase() === em);
        draft[em] = {
          status: nextMarks[em],
          baseVersion: existingRec?.version ?? 0,
          correctionReason: nextReasons[em] ?? '',
          updatedAt: nowIso,
        };
      }
      saveOfflineDraft(activeSession.id, draft);
      setOfflineDraft(draft);
    },
    [activeSession, roster, sessionRecords]
  );

  const handleMarkChange = useCallback(
    (studentEmail: string, nextStatus: AttendanceStatus) => {
      triggerHaptic(12);
      const key = studentEmail.toLowerCase();
      setMarks((prev) => {
        const updatedMarks = { ...prev, [key]: nextStatus };
        if (activeSession && !isOnline) {
          persistOfflineMarks(updatedMarks, correctionReasons);
        }
        return updatedMarks;
      });
      setRecentMarkedEmail(key);
      window.setTimeout(() => {
        setRecentMarkedEmail((cur) => (cur === key ? null : cur));
      }, 260);
    },
    [activeSession, correctionReasons, isOnline, persistOfflineMarks]
  );

  // Desktop keyboard shortcuts: ↑/↓ move row, P/L/A/E mark active student
  useEffect(() => {
    if (!canEditDraft || !activeSession || activeSession.status === 'cancelled') return;
    if (qrOpen || startOpen || submitConfirmOpen || closeQrConfirmOpen || cancelOpen || subOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (visibleEmails.length === 0) return;

      const key = e.key.toLowerCase();
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const curIdx = activeRowEmail ? visibleEmails.indexOf(activeRowEmail) : -1;
        const nextIdx =
          e.key === 'ArrowDown'
            ? (curIdx + 1) % visibleEmails.length
            : (curIdx - 1 + visibleEmails.length) % visibleEmails.length;
        const nextEmail = visibleEmails[nextIdx];
        setActiveRowEmail(nextEmail);
        const el = document.getElementById(`roll-row-${encodeURIComponent(nextEmail)}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        return;
      }

      if (!activeRowEmail) return;
      if (key === 'p') {
        e.preventDefault();
        handleMarkChange(activeRowEmail, 'present');
      } else if (key === 'l') {
        e.preventDefault();
        handleMarkChange(activeRowEmail, 'late');
      } else if (key === 'a') {
        e.preventDefault();
        handleMarkChange(activeRowEmail, 'absent');
      } else if (key === 'e') {
        e.preventDefault();
        handleMarkChange(activeRowEmail, 'leave');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeRowEmail,
    activeSession,
    canEditDraft,
    cancelOpen,
    closeQrConfirmOpen,
    handleMarkChange,
    qrOpen,
    startOpen,
    subOpen,
    submitConfirmOpen,
    visibleEmails,
  ]);

  if (!profile) return null;

  const selectedHoliday = data.holidays.find((h) => h.date === startForm.date);
  const qrCheckedInCount = qrRecentCheckIns.length;
  const hasLocalDraft = Object.keys(offlineDraft).length > 0;

  const handleMarkAllPresent = () => {
    const prevSnapshot: Record<string, AttendanceStatus> = { ...marks };
    const next: Record<string, AttendanceStatus> = { ...marks };
    let changedCount = 0;
    for (const st of roster) {
      const em = st.studentEmail.toLowerCase();
      if (next[em] !== 'leave' && next[em] !== 'present') {
        next[em] = 'present';
        changedCount++;
      }
    }
    if (changedCount === 0) return;
    triggerHaptic(16);
    setActionSuccess(null);
    setMarks(next);
    pushToast({
      message: t.attendance.markedAllPresentNotice.replace('{count}', String(changedCount)),
      tone: 'success',
      actionLabel: t.attendance.undo,
      onAction: () => {
        setMarks(prevSnapshot);
        pushToast({ message: t.attendance.markedAllRestored, tone: 'info' });
      },
    });
  };

  const handleSaveOfflineLocal = () => {
    if (!activeSession) return;
    persistOfflineMarks(marks, correctionReasons);
    setSaveState('saved_local');
    pushToast({ message: t.attendance.draftSavedToast, tone: 'info' });
  };

  const handleStartSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setActionSuccess(null);

    const cls = data.classes.find((c) => c.id === startForm.classId);
    if (!cls) {
      setActionError(t.attendance.selectClassError);
      return;
    }

    if (selectedHoliday && startForm.holidayReason.trim().length < 5) {
      setActionError(t.attendance.holidayReasonError.replace('{name}', selectedHoliday.name));
      return;
    }

    const classRoster = data.enrolments
      .filter((en) => en.classId === cls.id && en.active)
      .map((en) => ({
        studentUid: en.studentUid,
        studentEmail: en.studentEmail.toLowerCase(),
        studentName: en.studentName,
        studentCode: en.studentCode,
      }));

    const room = data.rooms.find((r) => r.id === cls.roomId);
    const initialStatus = isMonitor ? 'draft' : 'open';
    const clock = getAuthoritativeNow();

    setBusy(true);
    try {
      const payload = {
        classId: cls.id,
        className: cls.name,
        subjectId: cls.subjectId,
        subjectName: cls.subjectName,
        departmentId: cls.departmentId,
        semesterId: cls.semesterId,
        date: startForm.date,
        startTime: startForm.startTime,
        endTime: startForm.endTime,
        roomId: cls.roomId,
        roomCode: room?.code ?? '',
        lecturerUid: cls.lecturerUid,
        lecturerName: cls.lecturerName,
        substituteUid: '',
        substituteName: '',
        monitorUid: cls.monitorUid,
        status: initialStatus as AttendanceSession['status'],
        isMakeup: startForm.isMakeup,
        holidayReason: selectedHoliday ? startForm.holidayReason.trim() : '',
        lateThresholdMinutes: Math.round(cls.lateThresholdMinutes),
        roster: classRoster,
        openedAt: clock.iso,
        openedAtMs: clock.epochMs,
        ...(initialStatus === 'open' && !isDemoMode ? { openedAtTs: serverTimestamp() } : {}),
        version: 1,
      };

      let newId = '';
      if (isDemoMode) {
        newId = `sess-${Date.now()}`;
        mutateDemo((prev) => ({
          ...prev,
          sessions: [
            { id: newId, ...payload, createdAt: clock.iso, updatedAt: clock.iso },
            ...prev.sessions,
          ],
        }));
      } else {
        newId = await createSimpleDoc(profile, 'sessions', payload, 'START_SESSION', clock);
        await refreshScope(['sessions', 'records']);
      }
      setStartOpen(false);
      setSelectedSessionId(newId);
      setActionSuccess(
        (initialStatus === 'draft'
          ? t.attendance.draftCreatedSuccess
          : t.attendance.sessionOpenedSuccess
        ).replace('{className}', cls.name)
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  const handlePersistMarks = async (finalizeStatus?: 'draft' | 'submitted', autoAbsentUnchecked = false) => {
    if (!activeSession) return;
    setActionError(null);
    setActionSuccess(null);
    setLastSubmitArgs({ finalizeStatus, autoAbsentUnchecked });

    if (!isOnline) {
      handleSaveOfflineLocal();
      setSubmitConfirmOpen(false);
      setCloseQrConfirmOpen(false);
      return;
    }

    if (activeSession.status === 'submitted') {
      for (const st of roster) {
        const em = st.studentEmail.toLowerCase();
        const existing = sessionRecords.find((r) => r.studentEmail.toLowerCase() === em);
        const nextStatus = marks[em];
        if (nextStatus && existing && existing.status !== nextStatus) {
          if ((correctionReasons[em] ?? '').trim().length < 3) {
            setActionError(
              t.attendance.correctionMinError
                .replace('{name}', st.studentName)
                .replace('{from}', t.status[existing.status])
                .replace('{to}', t.status[nextStatus])
            );
            setSaveState('failed');
            setSubmitConfirmOpen(false);
            return;
          }
        }
      }
    }

    setBusy(true);
    setSaveState('saving');
    const clock = getAuthoritativeNow();
    try {
      const pendingWrites: PendingRecordWrite[] = roster
        .map((st) => {
          const em = st.studentEmail.toLowerCase();
          const existing = sessionRecords.find((r) => r.studentEmail.toLowerCase() === em);
          const liveEnrolment = data.enrolments.find(
            (en) => en.classId === activeSession.classId && en.studentEmail.toLowerCase() === em
          );
          let statusToSave = marks[em];
          let method: 'manual' | 'qr' | 'leave' | 'auto' = existing?.method ?? 'manual';

          if (!statusToSave && autoAbsentUnchecked) {
            statusToSave = 'absent';
            method = 'auto';
          }
          if (!statusToSave) return null;

          const changed = !existing || existing.status !== statusToSave;
          if (!changed && !autoAbsentUnchecked) return null;

          return {
            recordId: `${activeSession.id}__${em}`,
            studentUid: liveEnrolment?.studentUid ?? st.studentUid,
            studentEmail: em,
            studentName: st.studentName,
            studentCode: st.studentCode,
            status: statusToSave,
            method: (existing?.method === 'qr' && existing.status === statusToSave ? 'qr' : method) as
              | 'manual'
              | 'qr'
              | 'leave'
              | 'auto',
            correctionReason: correctionReasons[em] ?? '',
            expectedBaseVersion: offlineDraft[em]?.baseVersion ?? existing?.version,
            existing,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      let skippedAlreadyApplied = 0;

      if (isDemoMode) {
        mutateDemo((prev) => {
          const nextRecords = [...prev.records];
          for (const w of pendingWrites) {
            const nextRec: AttendanceRecord = {
              id: w.recordId,
              sessionId: activeSession.id,
              classId: activeSession.classId,
              className: activeSession.className,
              subjectId: activeSession.subjectId,
              subjectName: activeSession.subjectName,
              departmentId: activeSession.departmentId,
              date: activeSession.date,
              lecturerUid: activeSession.lecturerUid,
              substituteUid: activeSession.substituteUid,
              monitorUid: activeSession.monitorUid,
              studentUid: w.studentUid,
              studentEmail: w.studentEmail,
              studentName: w.studentName,
              studentCode: w.studentCode,
              status: w.status,
              method: w.method,
              checkedInAt: w.existing?.checkedInAt ?? clock.iso,
              markedByUid: profile.uid,
              correctionReason: w.correctionReason,
              version: (w.existing?.version ?? 0) + 1,
              updatedAt: clock.iso,
            };
            const idx = nextRecords.findIndex((r) => r.id === w.recordId);
            if (idx >= 0) nextRecords[idx] = nextRec;
            else nextRecords.unshift(nextRec);
          }

          const nextSessions =
            finalizeStatus === 'submitted' && canConfirmSession
              ? prev.sessions.map((s) =>
                  s.id === activeSession.id
                    ? {
                        ...s,
                        status: 'submitted' as const,
                        submittedAt: clock.iso,
                        submittedByUid: profile.uid,
                        version: activeSession.version + 1,
                        updatedAt: clock.iso,
                      }
                    : s
                )
              : prev.sessions;

          return { ...prev, records: nextRecords, sessions: nextSessions };
        });
        if (finalizeStatus === 'submitted' && canConfirmSession) {
          setQrOpen(false);
        }
      } else {
        // Persist local backup BEFORE network write so a dropped connection mid-batch never loses marks
        persistOfflineMarks(marks, correctionReasons);

        const result = await submitSessionAtomically(
          profile,
          activeSession,
          pendingWrites,
          finalizeStatus === 'submitted' && canConfirmSession ? 'submitted' : finalizeStatus,
          clock
        );
        skippedAlreadyApplied = result.skippedAlreadyApplied;

        if (result.sessionSubmitted) {
          // Notification failures must NEVER make a successful submission look failed
          const alertTargets = roster
            .map((st) => {
              if (!st.studentUid) return null;
              const em = st.studentEmail.toLowerCase();
              const priorRecs = data.records.filter(
                (r) =>
                  r.sessionId !== activeSession.id &&
                  r.studentEmail.toLowerCase() === em &&
                  r.status !== 'leave'
              );
              const curMark: AttendanceStatus = marks[em] ?? (autoAbsentUnchecked ? 'absent' : 'present');
              const countable = priorRecs.length + (curMark !== 'leave' ? 1 : 0);
              const attended =
                priorRecs.filter((r) => r.status === 'present' || r.status === 'late').length +
                (curMark === 'present' || curMark === 'late' ? 1 : 0);
              if (countable === 0) return null;
              const pct = Math.round((attended / countable) * 100);
              return pct < data.settings.lowAttendanceThreshold ? { uid: st.studentUid, pct } : null;
            })
            .filter((x): x is { uid: string; pct: number } => x !== null);

          const notifResult = await runNotificationsSafely(alertTargets, async (target) => {
            await createNotification(
              target.uid,
              {
                title: 'Low Attendance Alert',
                body: `Your attendance rate is ${target.pct}%, below the ${data.settings.lowAttendanceThreshold}% college threshold.`,
                kind: 'low_attendance',
                linkTab: 'dashboard',
                classId: activeSession.classId,
                sessionId: activeSession.id,
                departmentId: activeSession.departmentId,
              },
              clock
            );
          });

          if (notifResult.failed > 0) {
            pushToast({ message: t.reliability.notificationPartialWarning, tone: 'warning' });
          }

          await stopAndClear();
          setQrOpen(false);
        }
      }

      // Server confirmed all chunks -> safe to clear offline draft
      clearOfflineDraft(activeSession.id);
      setOfflineDraft({});
      setSaveState('saved');
      setLastSubmitArgs(null);
      if (!isDemoMode) await refreshScope(['sessions', 'records', 'notifications']);
      setSubmitConfirmOpen(false);
      setCloseQrConfirmOpen(false);
      triggerHaptic(18);
      if (skippedAlreadyApplied > 0) {
        pushToast({
          message: t.reliability.resumedRetryHint.replace('{count}', String(skippedAlreadyApplied)),
          tone: 'info',
        });
      }
      setActionSuccess(
        finalizeStatus === 'submitted'
          ? t.attendance.sessionSubmittedSuccess
          : t.attendance.marksSavedSuccess
      );
    } catch (err) {
      // Keep offline draft intact on any failure so user can safely retry
      if (!isDemoMode) {
        persistOfflineMarks(marks, correctionReasons);
      }
      setSaveState('failed');
      setActionError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  const handleCancelSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || cancelReason.trim().length < 3) return;
    setBusy(true);
    try {
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          sessions: prev.sessions.map((s) =>
            s.id === activeSession.id
              ? { ...s, status: 'cancelled', cancelReason: cancelReason.trim(), version: s.version + 1 }
              : s
          ),
        }));
      } else {
        await updateSimpleDoc(
          profile,
          'sessions',
          activeSession.id,
          `status=${activeSession.status}`,
          { status: 'cancelled', cancelReason: cancelReason.trim(), version: activeSession.version + 1 },
          'CANCEL_SESSION',
          cancelReason.trim()
        );
        await clearSessionQr(activeSession.id);
        await refreshScope(['sessions', 'records']);
      }
      setCancelOpen(false);
      setCancelReason('');
      setActionSuccess(t.attendance.sessionCancelledSuccess);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  const handleAssignSubstitute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    const subUser = data.users.find((u) => u.uid === subLecturerUid);
    setBusy(true);
    try {
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          sessions: prev.sessions.map((s) =>
            s.id === activeSession.id
              ? {
                  ...s,
                  substituteUid: subUser?.uid ?? '',
                  substituteName: subUser?.name ?? '',
                  version: s.version + 1,
                }
              : s
          ),
        }));
      } else {
        await updateSimpleDoc(
          profile,
          'sessions',
          activeSession.id,
          `substituteUid=${activeSession.substituteUid || 'none'}`,
          {
            substituteUid: subUser?.uid ?? '',
            substituteName: subUser?.name ?? '',
            version: activeSession.version + 1,
          },
          'ASSIGN_SUBSTITUTE'
        );
        if (subUser) {
          try {
            await createNotification(subUser.uid, {
              title: 'Substitute Session Assigned',
              body: `You have been granted single-session access to ${activeSession.className} on ${activeSession.date}.`,
              kind: 'session_reminder',
              linkTab: 'attendance',
              classId: activeSession.classId,
              sessionId: activeSession.id,
              departmentId: activeSession.departmentId,
            });
          } catch {
            pushToast({ message: t.reliability.notificationPartialWarning, tone: 'warning' });
          }
        }
        await refreshScope(['sessions', 'notifications']);
      }
      setSubOpen(false);
      setActionSuccess(
        subUser
          ? t.attendance.substituteAssignedSuccess.replace('{name}', subUser.name)
          : t.attendance.substituteClearedSuccess
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  const availableLecturersForSub = data.users.filter(
    (u) => u.role === 'lecturer' && u.active && u.uid !== activeSession?.lecturerUid
  );

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-[22px] font-extrabold text-ink">{t.attendance.pageTitle}</h2>
          <p className="text-[14px] text-ink-muted">{t.attendance.pageSubtitle}</p>
        </div>
        {(profile.role === 'admin' || profile.role === 'lecturer' || isMonitor) && (
          <Button
            onClick={() => {
              setStartForm({
                classId: data.classes[0]?.id ?? '',
                date: serverTime.date,
                startTime: serverTime.hm,
                endTime: '10:00',
                isMakeup: false,
                holidayReason: '',
              });
              setStartOpen(true);
            }}
          >
            <Plus className="w-4 h-4" />
            <span>{t.attendance.startSession}</span>
          </Button>
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {actionError && <ErrorBanner message={actionError} />}
      {actionSuccess && <SuccessBanner message={actionSuccess} />}
      <PartialDataBanner
        count={data.sessions.length}
        label={t.nav.attendance}
        hasMore={partialFlags.sessions}
        loading={loadingMore.sessions}
        onLoadMore={() => void loadMore('sessions')}
      />

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <SessionPicker
            sessions={data.sessions}
            activeSessionId={activeSession?.id ?? null}
            enrolments={data.enrolments}
            records={
              liveSessionRecords && activeSession
                ? [...liveSessionRecords, ...data.records.filter((r) => r.sessionId !== activeSession.id)]
                : data.records
            }
            hasOfflineDraft={hasOfflineDraft}
            onSelect={(id) => {
              setSelectedSessionId(id);
              setQrOpen(false);
              setActionError(null);
            }}
          />

          <div className="lg:col-span-8 space-y-4">
            {!activeSession ? (
              <EmptyState
                icon={<Play className="w-6 h-6" />}
                title={t.attendance.selectSessionTitle}
                description={t.attendance.selectSessionDesc}
              />
            ) : (
              <>
                <BentoCard
                  variant={activeSession.status === 'open' ? 'live' : 'hero'}
                  className="no-print p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-[22px] font-extrabold text-ink">
                          {activeSession.className}
                        </h3>
                        <StatusBadge status={activeSession.status === 'open' ? 'live' : activeSession.status} />
                        <SaveStateIndicator
                          status={saveState}
                          onRetry={
                            lastSubmitArgs
                              ? () =>
                                  void handlePersistMarks(
                                    lastSubmitArgs.finalizeStatus,
                                    lastSubmitArgs.autoAbsentUnchecked
                                  )
                              : undefined
                          }
                        />
                        {liveSyncActive && !autoRefreshing && (
                          <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-present-ink">
                            <Radio className="w-3.5 h-3.5 text-present" aria-hidden="true" />
                            {t.attendance.liveSyncActive}
                          </span>
                        )}
                        {autoRefreshing && (
                          <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-late-ink">
                            <RefreshCw className="w-3.5 h-3.5 animate-spin text-late" aria-hidden="true" />
                            {t.extras.autoRefreshing}
                          </span>
                        )}
                      </div>
                      <p className="text-[15px] text-ink-muted">
                        {activeSession.subjectName} · {activeSession.date} ({activeSession.startTime}–
                        {activeSession.endTime})
                      </p>
                      <p className="text-[13px] text-ink-muted tabular-nums">
                        {t.attendance.lateAfter} {activeSession.lateThresholdMinutes} {t.attendance.minutes} ·{' '}
                        {t.attendance.version} v{activeSession.version}
                        {activeSession.substituteName
                          ? ` · ${t.attendance.substituteShort}: ${activeSession.substituteName}`
                          : ''}
                      </p>
                      {activeSession.holidayReason && (
                        <p className="text-[14px] text-late-ink font-medium mt-1">
                          {t.attendance.holidayReasonPrefix}: {activeSession.holidayReason}
                        </p>
                      )}
                      {activeSession.cancelReason && (
                        <p className="text-[14px] text-absent-ink font-medium mt-1">
                          {t.attendance.cancelledPrefix}: {activeSession.cancelReason}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {canConfirmSession && activeSession.status === 'open' && (
                        <Button variant="lime" size="sm" onClick={() => setQrOpen(true)}>
                          <QrCode className="w-4 h-4" />
                          <span>{t.attendance.openQrCheckIn}</span>
                        </Button>
                      )}
                      {activeSession.status === 'submitted' && (
                        <Button variant="secondary" size="sm" onClick={() => window.print()}>
                          <Printer className="w-4 h-4" />
                          <span>{t.extras.printSheet}</span>
                        </Button>
                      )}
                      {isPrimaryOwnerOrAdmin && activeSession.status !== 'cancelled' && (
                        <>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setSubLecturerUid(activeSession.substituteUid || '');
                              setSubOpen(true);
                            }}
                          >
                            <UserCheck className="w-4 h-4" />
                            <span>{t.attendance.substituteShort}</span>
                          </Button>
                          {activeSession.status !== 'submitted' && (
                            <Button variant="danger" size="sm" onClick={() => setCancelOpen(true)}>
                              <Ban className="w-4 h-4" />
                              <span>{t.common.cancel}</span>
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Interactive Live RollStrip — click any block to jump to that student row */}
                  <div className="pt-3 border-t border-line space-y-1.5">
                    <RollStrip
                      entries={rollStripEntries}
                      showLegend
                      recentId={recentMarkedEmail}
                      onSelectEntry={handleJumpToStudent}
                    />
                    {roster.length > 0 && (
                      <p className="text-[12px] text-ink-muted">{t.rollStrip.clickToJump}</p>
                    )}
                  </div>

                  {hasLocalDraft && (
                    <div className="p-3.5 rounded-[14px] bg-late-soft border border-late/35 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-late-ink text-[14px] font-semibold">
                        <CloudOff className="w-5 h-5 shrink-0 text-late" />
                        <span>{t.attendance.draftSavedLocally}</span>
                      </div>
                      {isOnline && (
                        <Button size="sm" onClick={() => void handlePersistMarks()} disabled={busy}>
                          <RefreshCw className="w-4 h-4" />
                          <span>{t.attendance.syncDraft}</span>
                        </Button>
                      )}
                    </div>
                  )}
                </BentoCard>

                {activeSession.status !== 'cancelled' && (
                  <ManualRollCallList
                    session={activeSession}
                    roster={roster}
                    sessionRecords={sessionRecords}
                    marks={marks}
                    correctionReasons={correctionReasons}
                    liveCounts={liveCounts}
                    rollStripEntries={rollStripEntries}
                    recentMarkedEmail={recentMarkedEmail}
                    highlightedEmail={highlightedEmail}
                    activeRowEmail={activeRowEmail}
                    canEditDraft={canEditDraft}
                    isMonitor={isMonitor}
                    busy={busy}
                    printedAt={`${serverTime.date} ${serverTime.hm}`}
                    onMarkChange={handleMarkChange}
                    onCorrectionReasonChange={(em, val) =>
                      setCorrectionReasons((prev) => ({ ...prev, [em]: val }))
                    }
                    onMarkAllPresent={handleMarkAllPresent}
                    onSaveLocalDraft={handleSaveOfflineLocal}
                    onSaveMonitorDraft={() => void handlePersistMarks('draft')}
                    onOpenSubmitConfirm={() => setSubmitConfirmOpen(true)}
                    onSelectStripStudent={handleJumpToStudent}
                    onSelectActiveRow={setActiveRowEmail}
                    onVisibleEmailsChange={setVisibleEmails}
                  />
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Full-Screen High-Contrast Classroom QR Projector Modal */}
      <LiveQrProjectorModal
        open={qrOpen && activeSession?.status === 'open'}
        session={activeSession}
        qrDataUrl={qrDataUrl}
        qrSecondsLeft={qrSecondsLeft}
        qrCheckedInCount={qrCheckedInCount}
        rosterCount={roster.length}
        rollStripEntries={rollStripEntries}
        recentCheckIns={qrRecentCheckIns}
        liveSyncActive={liveSyncActive || isDemoMode}
        autoRefreshing={autoRefreshing}
        busy={busy}
        onClose={() => setQrOpen(false)}
        onCopyPayload={async () => {
          if (!qrPayloadText) return;
          const ok = await copyTextSafely(qrPayloadText);
          pushToast({
            message: ok ? t.attendance.payloadCopied : t.extras.copyFailed,
            tone: ok ? 'success' : 'warning',
          });
        }}
        onRefresh={() => {
          void refreshQr();
          if (!isDemoMode && activeSession) {
            void fetchSessionRecordsOnce(activeSession, profile).then(setLiveSessionRecords);
          }
        }}
        onRequestCloseSession={() => setCloseQrConfirmOpen(true)}
      />

      <SessionActionsModals
        classes={data.classes}
        selectedHoliday={selectedHoliday}
        activeSession={activeSession}
        availableLecturersForSub={availableLecturersForSub}
        liveCounts={liveCounts}
        qrCheckedInCount={qrCheckedInCount}
        isMonitor={isMonitor}
        busy={busy}
        startOpen={startOpen}
        startForm={startForm}
        onStartFormChange={setStartForm}
        onCloseStart={() => setStartOpen(false)}
        onSubmitStart={(e) => void handleStartSession(e)}
        cancelOpen={cancelOpen}
        cancelReason={cancelReason}
        onCancelReasonChange={setCancelReason}
        onCloseCancel={() => setCancelOpen(false)}
        onSubmitCancel={(e) => void handleCancelSession(e)}
        subOpen={subOpen}
        subLecturerUid={subLecturerUid}
        onSubLecturerUidChange={setSubLecturerUid}
        onCloseSub={() => setSubOpen(false)}
        onSubmitSub={(e) => void handleAssignSubstitute(e)}
        submitConfirmOpen={submitConfirmOpen}
        onCloseSubmitConfirm={() => setSubmitConfirmOpen(false)}
        onConfirmSubmit={() => void handlePersistMarks('submitted', true)}
        closeQrConfirmOpen={closeQrConfirmOpen}
        onCloseQrConfirm={() => setCloseQrConfirmOpen(false)}
        onConfirmCloseQr={() => void handlePersistMarks('submitted', true)}
      />
    </div>
  );
};
