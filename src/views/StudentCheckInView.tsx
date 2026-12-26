import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Flashlight,
  Keyboard,
  QrCode,
  RefreshCw,
  ShieldCheck,
  SwitchCamera,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import { submitStudentQrCheckIn } from '../lib/firestoreService';
import {
  BentoCard,
  Button,
  EmptyState,
  ErrorBanner,
  Input,
  LoadingSkeleton,
  PaginationBar,
  RingGauge,
  StatusBadge,
  triggerHaptic,
} from '../components/ui/DesignSystem';

const PAGE_SIZE = 10;

type CheckInOutcome =
  | { kind: 'success'; className: string; timeLabel: string }
  | { kind: 'late'; className: string; timeLabel: string }
  | { kind: 'expired'; detail?: string }
  | { kind: 'camera_blocked' }
  | { kind: 'already' }
  | { kind: 'error'; detail: string };

export const StudentCheckInView: React.FC = () => {
  const { profile, isDemoMode } = useAuth();
  const { data, loading, error, refresh, mutateDemo, serverTime } = useData();
  const { t } = useLanguage();

  const [tokenInput, setTokenInput] = useState('');
  const [manualOpen, setManualOpen] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<CheckInOutcome | null>(null);
  const [showConfirmOverlay, setShowConfirmOverlay] = useState(false);
  const [page, setPage] = useState(1);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const manualInputRef = useRef<HTMLInputElement | null>(null);

  // Refs that prevent stale closures & duplicate rapid submissions on consecutive camera frames
  const scanLockRef = useRef(false);
  const submitTokenRef = useRef<(rawToken: string) => Promise<void>>(async () => {});

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
    setTorchSupported(false);
    setTorchOn(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const submitToken = useCallback(
    async (rawToken: string) => {
      if (!profile || !rawToken.trim() || scanLockRef.current) return;
      scanLockRef.current = true;
      setOutcome(null);
      setBusy(true);
      try {
        let parsed: { sessionId?: unknown; code?: unknown };
        try {
          parsed = JSON.parse(rawToken.trim()) as { sessionId?: unknown; code?: unknown };
        } catch {
          throw new Error('Invalid QR code format. Expected JSON containing sessionId and code.');
        }
        if (typeof parsed.sessionId !== 'string' || typeof parsed.code !== 'string') {
          throw new Error('QR payload must include both sessionId and code.');
        }
        const sessionId = parsed.sessionId;
        const qrCode = parsed.code;

        if (isDemoMode) {
          const session = data.sessions.find((s) => s.id === sessionId);
          if (!session || session.status !== 'open') {
            throw new Error('Session is not currently open for QR check-in.');
          }
          const recId = `${session.id}__${profile.email.toLowerCase()}`;
          if (data.records.some((r) => r.id === recId)) {
            throw new Error('You have already checked in to this session.');
          }
          const openedAtMs = session.openedAtMs ?? Date.now();
          const status =
            Date.now() > openedAtMs + session.lateThresholdMinutes * 60_000 ? 'late' : 'present';
          mutateDemo((prev) => ({
            ...prev,
            records: [
              {
                id: recId,
                sessionId: session.id,
                classId: session.classId,
                className: session.className,
                subjectId: session.subjectId,
                subjectName: session.subjectName,
                departmentId: session.departmentId,
                date: session.date,
                lecturerUid: session.lecturerUid,
                substituteUid: session.substituteUid,
                monitorUid: session.monitorUid,
                studentUid: profile.uid,
                studentEmail: profile.email.toLowerCase(),
                studentName: profile.name,
                studentCode: profile.studentCode ?? '',
                status,
                method: 'qr',
                checkedInAt: serverTime.iso,
                markedByUid: profile.uid,
                qrCode,
                version: 1,
                updatedAt: serverTime.iso,
              },
              ...prev.records,
            ],
          }));
          triggerHaptic(20);
          setOutcome(
            status === 'late'
              ? { kind: 'late', className: session.className, timeLabel: serverTime.hm }
              : { kind: 'success', className: session.className, timeLabel: serverTime.hm }
          );
          setShowConfirmOverlay(true);
          setTokenInput('');
          stopCamera();
          return;
        }

        const result = await submitStudentQrCheckIn(profile, sessionId, qrCode);
        await refresh();
        triggerHaptic(20);
        setOutcome(
          result.status === 'late'
            ? { kind: 'late', className: result.session.className, timeLabel: serverTime.hm }
            : { kind: 'success', className: result.session.className, timeLabel: serverTime.hm }
        );
        setShowConfirmOverlay(true);
        setTokenInput('');
        stopCamera();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to complete QR check-in.';
        if (/already checked in/i.test(msg)) {
          setOutcome({ kind: 'already' });
        } else if (
          /expired|rotate|mismatch|permission-denied|insufficient permissions|not currently open|invalid qr|invalid/i.test(
            msg
          )
        ) {
          setOutcome({ kind: 'expired', detail: msg });
        } else {
          setOutcome({ kind: 'error', detail: msg });
        }
      } finally {
        setBusy(false);
        scanLockRef.current = false;
      }
    },
    [data.records, data.sessions, isDemoMode, mutateDemo, profile, refresh, serverTime.hm, serverTime.iso, stopCamera]
  );

  useEffect(() => {
    submitTokenRef.current = submitToken;
  }, [submitToken]);

  const startCamera = useCallback(
    async (modeOverride?: 'environment' | 'user') => {
      const targetMode = modeOverride ?? facingMode;
      setOutcome(null);
      stopCamera();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setOutcome({ kind: 'camera_blocked' });
        setManualOpen(true);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: targetMode } },
        });
        streamRef.current = stream;
        const [videoTrack] = stream.getVideoTracks();
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
          setTorchSupported(Boolean(caps.torch));
        }
        setCameraActive(true);
        window.setTimeout(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            void videoRef.current.play();
          }
        }, 50);
      } catch {
        setOutcome({ kind: 'camera_blocked' });
        setManualOpen(true);
      }
    },
    [facingMode, stopCamera]
  );

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet & { torch: boolean }],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleSwitchCamera = () => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    if (cameraActive) {
      void startCamera(nextMode);
    }
  };

  // Fresh-ref RAF scanner loop with scan-lock guard
  useEffect(() => {
    if (!cameraActive) return;
    let rafId = 0;
    let cancelled = false;

    const scanFrame = () => {
      if (cancelled) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA && !scanLockRef.current) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height);
          if (code?.data) {
            stopCamera();
            void submitTokenRef.current(code.data);
            return;
          }
        }
      }
      rafId = window.requestAnimationFrame(scanFrame);
    };

    rafId = window.requestAnimationFrame(scanFrame);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [cameraActive, stopCamera]);

  const stats = useMemo(() => {
    const present = data.records.filter((r) => r.status === 'present').length;
    const late = data.records.filter((r) => r.status === 'late').length;
    const absent = data.records.filter((r) => r.status === 'absent').length;
    const leave = data.records.filter((r) => r.status === 'leave').length;
    const countable = present + late + absent;
    const rate = countable === 0 ? null : Math.round(((present + late) / countable) * 100);
    return { countable, present, late, absent, leave, rate };
  }, [data.records]);

  const totalPages = Math.max(1, Math.ceil(data.records.length / PAGE_SIZE));
  const pagedRecords = data.records.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const threshold = data.settings.lowAttendanceThreshold;

  if (!profile) return null;

  const renderOutcomeCard = () => {
    if (!outcome) return null;

    if (outcome.kind === 'success') {
      return (
        <div
          role="status"
          className="p-4 rounded-[16px] bg-present-soft border border-present/40 space-y-2 rc-animate-confirm"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 shrink-0 text-present mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-display text-[17px] font-bold text-present-ink">
                {t.checkin.stateSuccessTitle}
              </p>
              <p className="text-[14px] text-ink leading-relaxed">
                {t.checkin.stateSuccessNext.replace('{className}', outcome.className)}
              </p>
            </div>
          </div>
        </div>
      );
    }

    if (outcome.kind === 'late') {
      return (
        <div
          role="status"
          className="p-4 rounded-[16px] bg-late-soft border border-late/40 space-y-2 rc-animate-confirm"
        >
          <div className="flex items-start gap-3">
            <Clock className="w-6 h-6 shrink-0 text-late mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-display text-[17px] font-bold text-late-ink">
                {t.checkin.stateLateTitle}
              </p>
              <p className="text-[14px] text-ink leading-relaxed">
                {t.checkin.stateLateNext.replace('{className}', outcome.className)}
              </p>
            </div>
          </div>
        </div>
      );
    }

    if (outcome.kind === 'expired') {
      return (
        <div role="alert" className="p-4 rounded-[16px] bg-late-soft border border-late/40 space-y-3">
          <div className="flex items-start gap-3">
            <RefreshCw className="w-6 h-6 shrink-0 text-late mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-display text-[17px] font-bold text-late-ink">
                {t.checkin.stateExpiredTitle}
              </p>
              <p className="text-[14px] text-ink leading-relaxed">{t.checkin.stateExpiredNext}</p>
            </div>
          </div>
          <Button size="sm" onClick={() => void startCamera()}>
            <Camera className="w-4 h-4" />
            <span>{t.checkin.scanAgain}</span>
          </Button>
        </div>
      );
    }

    if (outcome.kind === 'camera_blocked') {
      return (
        <div role="alert" className="p-4 rounded-[16px] bg-absent-soft border border-absent/35 space-y-3">
          <div className="flex items-start gap-3">
            <CameraOff className="w-6 h-6 shrink-0 text-absent mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-display text-[17px] font-bold text-absent-ink">
                {t.checkin.stateCameraBlockedTitle}
              </p>
              <p className="text-[14px] text-ink leading-relaxed">
                {t.checkin.stateCameraBlockedNext}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => void startCamera()}>
              <Camera className="w-4 h-4" />
              <span>{t.checkin.tryCameraAgain}</span>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setManualOpen(true);
                window.setTimeout(() => manualInputRef.current?.focus(), 60);
              }}
            >
              <Keyboard className="w-4 h-4" />
              <span>{t.checkin.useManualCode}</span>
            </Button>
          </div>
        </div>
      );
    }

    if (outcome.kind === 'already') {
      return (
        <div role="status" className="p-4 rounded-[16px] bg-leave-soft border border-leave/35 space-y-1">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 shrink-0 text-leave mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-display text-[17px] font-bold text-leave-ink">
                {t.checkin.stateAlreadyTitle}
              </p>
              <p className="text-[14px] text-ink leading-relaxed">{t.checkin.stateAlreadyNext}</p>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div role="alert" className="p-4 rounded-[16px] bg-absent-soft border border-absent/35 space-y-3">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-6 h-6 shrink-0 text-absent mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-display text-[17px] font-bold text-absent-ink">
              {t.checkin.stateErrorTitle}
            </p>
            <p className="text-[14px] text-ink leading-relaxed">{t.checkin.stateErrorNext}</p>
            {outcome.detail && <p className="text-[14px] text-ink-muted">{outcome.detail}</p>}
          </div>
        </div>
        <Button size="sm" variant="secondary" onClick={() => void startCamera()}>
          <Camera className="w-4 h-4" />
          <span>{t.checkin.scanAgain}</span>
        </Button>
      </div>
    );
  };

  const isConfirmedOverlay =
    showConfirmOverlay && outcome && (outcome.kind === 'success' || outcome.kind === 'late');

  return (
    <div className="space-y-6">
      {isConfirmedOverlay && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={outcome.kind === 'late' ? t.checkin.stateLateTitle : t.checkin.stateSuccessTitle}
          className={`fixed inset-0 z-50 flex flex-col items-center justify-center p-6 text-center rc-animate-confirm ${
            outcome.kind === 'late'
              ? 'bg-late-soft text-late-ink'
              : 'bg-lime text-lime-ink'
          }`}
        >
          <div className="max-w-sm w-full space-y-6">
            <div
              className={`w-20 h-20 mx-auto rounded-full flex items-center justify-center ${
                outcome.kind === 'late' ? 'bg-late/15' : 'bg-lime-ink/10'
              }`}
            >
              {outcome.kind === 'late' ? (
                <Clock className="w-11 h-11 text-late" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-11 h-11 text-lime-ink" aria-hidden="true" />
              )}
            </div>
            <div className="space-y-2">
              <h2 className="font-display text-[32px] font-extrabold leading-tight">
                {outcome.kind === 'late' ? t.status.late : t.status.present}
              </h2>
              <p className="text-[18px] font-bold">{outcome.className}</p>
            </div>
            <dl
              className={`py-4 border-y space-y-2 text-[15px] ${
                outcome.kind === 'late' ? 'border-late/30' : 'border-lime-ink/20'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <dt className="opacity-80">{t.checkin.confirmOverlayTimeLabel}</dt>
                <dd className="font-bold tabular-nums">{outcome.timeLabel}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="opacity-80">{t.checkin.confirmOverlayStatusLabel}</dt>
                <dd className="font-bold">
                  {outcome.kind === 'late' ? t.status.late : t.status.present}
                </dd>
              </div>
            </dl>
            <Button
              variant="primary"
              size="lg"
              onClick={() => setShowConfirmOverlay(false)}
              className="w-full min-h-[52px]"
            >
              {t.checkin.confirmOverlayDone}
            </Button>
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <BentoCard variant="hero" className="lg:col-span-7 p-5 sm:p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-[14px] bg-violet text-white flex items-center justify-center shrink-0 rc-shadow-card">
              <QrCode className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-display text-[21px] font-extrabold text-ink">{t.checkin.title}</h2>
              <p className="text-[15px] text-ink-muted">{t.checkin.subtitle}</p>
            </div>
          </div>

          {renderOutcomeCard()}

          <div className="space-y-3">
            {cameraActive ? (
              <div className="space-y-3">
                {/* Modern Viewfinder Frame with Corner Brackets + Scan Line */}
                <div className="relative rounded-[20px] overflow-hidden bg-bar-bg aspect-video border border-line-strong rc-shadow-float">
                  <video ref={videoRef} className="w-full h-full object-cover" playsInline muted />
                  <canvas ref={canvasRef} className="hidden" />

                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                    <div className="relative w-48 h-48 sm:w-56 sm:h-56">
                      <span className="absolute top-0 left-0 w-7 h-7 border-t-4 border-l-4 border-lime rounded-tl-[12px]" />
                      <span className="absolute top-0 right-0 w-7 h-7 border-t-4 border-r-4 border-lime rounded-tr-[12px]" />
                      <span className="absolute bottom-0 left-0 w-7 h-7 border-b-4 border-l-4 border-lime rounded-bl-[12px]" />
                      <span className="absolute bottom-0 right-0 w-7 h-7 border-b-4 border-r-4 border-lime rounded-br-[12px]" />
                      <div className="absolute inset-x-2 inset-y-2 overflow-hidden">
                        <div className="w-full h-0.5 bg-lime shadow-[0_0_10px_#C8F55A] rc-scan-line" />
                      </div>
                    </div>
                  </div>

                  <div className="absolute bottom-3 inset-x-3 flex justify-center">
                    <span className="px-3 py-1 rounded-full bg-bar-bg text-bar-ink text-[12px] font-semibold">
                      {t.checkin.alignQrHint}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={stopCamera} className="flex-1 min-w-[140px]">
                    <CameraOff className="w-4 h-4" />
                    <span>{t.checkin.stopCamera}</span>
                  </Button>
                  <Button variant="secondary" onClick={handleSwitchCamera}>
                    <SwitchCamera className="w-4 h-4" />
                    <span>{t.checkin.switchCamera}</span>
                  </Button>
                  {torchSupported && (
                    <Button
                      variant={torchOn ? 'lime' : 'secondary'}
                      onClick={() => void handleToggleTorch()}
                    >
                      <Flashlight className="w-4 h-4" />
                      <span>{t.checkin.toggleTorch}</span>
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <Button size="lg" onClick={() => void startCamera()} className="w-full min-h-[56px] text-[16px]">
                <Camera className="w-5 h-5" />
                <span>{t.checkin.startCamera}</span>
              </Button>
            )}
          </div>

          {/* Collapsible Manual JSON Code Fallback */}
          <div className="pt-3 border-t border-line space-y-3">
            <button
              type="button"
              onClick={() => setManualOpen((v) => !v)}
              className="min-h-[44px] w-full flex items-center justify-between gap-2 text-[14px] font-semibold text-violet-ink hover:text-violet cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Keyboard className="w-4 h-4" />
                <span>{manualOpen ? t.checkin.hideManualEntry : t.checkin.showManualEntry}</span>
              </span>
              {manualOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {manualOpen && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitToken(tokenInput);
                }}
                className="space-y-3 rc-animate-confirm"
              >
                <Input
                  ref={manualInputRef}
                  label={t.checkin.manualTokenLabel}
                  placeholder='{"sessionId":"...","code":"..."}'
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                />
                <Button type="submit" variant="success" disabled={busy || !tokenInput.trim()} className="w-full">
                  <ShieldCheck className="w-4 h-4" />
                  <span>{t.checkin.submitCheckIn}</span>
                </Button>
              </form>
            )}
          </div>
        </BentoCard>

        {/* Overall Attendance Ring Card */}
        <BentoCard className="lg:col-span-5 p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-[19px] font-bold text-ink">{t.checkin.overallRate}</h2>
              <p className="text-[13px] text-ink-muted tabular-nums">
                {t.checkin.requiredThreshold}: {threshold}%
              </p>
            </div>
            {stats.rate !== null && (
              <StatusBadge
                status={stats.rate >= threshold ? 'present' : 'absent'}
                label={stats.rate >= threshold ? t.dashboard.onTrackBadge : t.dashboard.belowThresholdBadge}
              />
            )}
          </div>

          <div className="flex justify-center py-2">
            <RingGauge
              value={stats.rate}
              size={136}
              strokeWidth={12}
              tone={stats.rate === null ? 'violet' : stats.rate < threshold ? 'absent' : 'present'}
              sublabel={`${stats.present + stats.late}/${stats.countable}`}
            />
          </div>

          <dl className="divide-y divide-line text-[15px]">
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="font-semibold text-ink-muted">{t.status.present}</dt>
              <dd className="font-display text-[22px] font-extrabold text-present-ink tabular-nums">
                {stats.present}
              </dd>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="font-semibold text-ink-muted">{t.status.late}</dt>
              <dd className="font-display text-[22px] font-extrabold text-late-ink tabular-nums">
                {stats.late}
              </dd>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="font-semibold text-ink-muted">{t.status.absent}</dt>
              <dd className="font-display text-[22px] font-extrabold text-absent-ink tabular-nums">
                {stats.absent}
              </dd>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="font-semibold text-ink-muted">{t.status.leave}</dt>
              <dd className="font-display text-[22px] font-extrabold text-leave-ink tabular-nums">
                {stats.leave}
              </dd>
            </div>
          </dl>
        </BentoCard>
      </div>

      {/* Attendance History */}
      <BentoCard className="p-5 space-y-4">
        <h2 className="font-display text-[19px] font-bold text-ink">{t.checkin.myHistory}</h2>
        {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : pagedRecords.length === 0 ? (
          <EmptyState
            icon={<QrCode className="w-6 h-6" />}
            title={t.checkin.noHistoryTitle}
            description={t.checkin.noHistoryDesc}
          />
        ) : (
          <>
            <div className="space-y-2.5">
              {pagedRecords.map((rec) => (
                <div
                  key={rec.id}
                  className="p-4 rounded-[14px] border border-line bg-surface-subtle/60 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-bold text-[16px] text-ink">
                      {rec.className} — {rec.subjectName}
                    </p>
                    <p className="text-[13px] text-ink-muted tabular-nums">
                      {rec.date} · {rec.method.toUpperCase()}
                    </p>
                  </div>
                  <StatusBadge status={rec.status} />
                </div>
              ))}
            </div>
            <PaginationBar
              page={page}
              totalPages={totalPages}
              totalItems={data.records.length}
              onPageChange={setPage}
            />
          </>
        )}
      </BentoCard>
    </div>
  );
};
