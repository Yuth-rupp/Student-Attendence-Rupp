import React, { useEffect } from 'react';
import { CheckCircle2, Clock, Copy, Radio, RefreshCw, X } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { AttendanceRecord, AttendanceSession } from '../../types/models';
import {
  AvatarChip,
  BentoCard,
  Button,
  RingGauge,
  RollStrip,
  type RollStripEntry,
  StatusBadge,
} from '../ui/DesignSystem';

export const LiveQrProjectorModal: React.FC<{
  open: boolean;
  session: AttendanceSession | null;
  qrDataUrl: string | null;
  qrSecondsLeft: number;
  qrCheckedInCount: number;
  rosterCount: number;
  rollStripEntries: RollStripEntry[];
  recentCheckIns: AttendanceRecord[];
  liveSyncActive: boolean;
  autoRefreshing?: boolean;
  busy: boolean;
  onClose: () => void;
  onCopyPayload: () => void;
  onRefresh: () => void;
  onRequestCloseSession: () => void;
}> = ({
  open,
  session,
  qrDataUrl,
  qrSecondsLeft,
  qrCheckedInCount,
  rosterCount,
  rollStripEntries,
  recentCheckIns,
  liveSyncActive,
  autoRefreshing = false,
  busy,
  onClose,
  onCopyPayload,
  onRefresh,
  onRequestCloseSession,
}) => {
  const { t } = useLanguage();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !session) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-bar-bg text-bar-ink flex flex-col overflow-y-auto rc-animate-confirm"
      role="dialog"
      aria-modal="true"
      aria-label={t.attendance.projectorTitle}
    >
      {/* Top Projector Bar */}
      <header className="px-5 sm:px-8 py-4 border-b border-white/15 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <StatusBadge status="live" />
            {liveSyncActive && (
              <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-lime">
                <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                {t.attendance.liveSyncActive}
              </span>
            )}
            {autoRefreshing && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/20 text-[12px] font-semibold text-bar-ink">
                <RefreshCw className="w-3 h-3 animate-spin" aria-hidden="true" />
                {t.extras.autoRefreshing}
              </span>
            )}
          </div>
          <h2 className="font-display text-[22px] sm:text-[28px] font-extrabold text-bar-ink leading-tight">
            {session.className} — {session.subjectName}
          </h2>
          <p className="text-[14px] text-bar-muted tabular-nums">
            {session.date} · {session.startTime}–{session.endTime}
            {session.roomCode ? ` · ${t.common.room} ${session.roomCode}` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={t.common.close}
          className="min-w-[44px] min-h-[44px] px-4 rounded-full bg-white/10 hover:bg-white/20 text-bar-ink inline-flex items-center gap-2 text-[14px] font-semibold cursor-pointer transition-colors"
        >
          <X className="w-5 h-5" />
          <span>{t.common.close}</span>
        </button>
      </header>

      {/* Main Projector Grid */}
      <div className="flex-1 max-w-6xl w-full mx-auto px-5 sm:px-8 py-6 sm:py-10 grid lg:grid-cols-12 gap-8 items-center">
        {/* Left: Giant Crisp QR Code + 30s Countdown Ring */}
        <div className="lg:col-span-6 flex flex-col items-center justify-center gap-6">
          <div className="p-5 sm:p-7 rounded-[28px] bg-white rc-shadow-float border-4 border-lime">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={t.attendance.projectorTitle}
                className="w-64 h-64 sm:w-80 sm:h-80 rounded-[12px]"
              />
            ) : (
              <div className="w-64 h-64 sm:w-80 sm:h-80 rounded-[12px] bg-surface-subtle animate-pulse" />
            )}
          </div>

          <div className="flex items-center gap-4 px-5 py-3 rounded-full bg-white/10 border border-white/15">
            <RingGauge
              value={qrSecondsLeft}
              max={30}
              size={68}
              strokeWidth={7}
              tone={qrSecondsLeft <= 6 ? 'late' : 'lime'}
              displayText={`${qrSecondsLeft}${t.attendance.seconds}`}
            />
            <div>
              <p className="text-[15px] font-bold text-bar-ink">{t.attendance.rotatesIn}</p>
              <p className="text-[13px] text-bar-muted">{t.auth.featureQrDesc}</p>
            </div>
          </div>
        </div>

        {/* Right: Live Headcount + Live RollStrip + Recent Check-Ins Ticker */}
        <div className="lg:col-span-6 space-y-5">
          <BentoCard variant="dark" className="p-6 space-y-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[14px] font-semibold text-bar-muted">{t.attendance.liveHeadcount}</p>
                <p className="font-display text-[48px] font-extrabold text-lime tabular-nums leading-none mt-1">
                  {qrCheckedInCount}
                  <span className="text-[28px] text-bar-muted font-bold"> / {rosterCount}</span>
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={onRefresh}>
                <RefreshCw className="w-4 h-4" />
                <span>{t.attendance.refreshCount}</span>
              </Button>
            </div>
            <p className="text-[14px] text-bar-muted">{t.attendance.compareHeadcountHint}</p>
            <div className="pt-3 border-t border-white/15">
              <RollStrip entries={rollStripEntries} showLegend inverted />
            </div>
          </BentoCard>

          {/* Recent Check-Ins Ticker */}
          <BentoCard variant="dark" className="p-5 space-y-3">
            <h3 className="font-display text-[16px] font-bold text-bar-ink">
              {t.attendance.recentCheckIns}
            </h3>
            {recentCheckIns.length === 0 ? (
              <p className="text-[14px] text-bar-muted py-2">{t.attendance.noCheckInsYet}</p>
            ) : (
              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {recentCheckIns.slice(0, 6).map((rec) => (
                  <div
                    key={rec.id}
                    className="px-3.5 py-2.5 rounded-[12px] bg-white/10 border border-white/10 flex items-center justify-between gap-3 rc-animate-confirm"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AvatarChip name={rec.studentName} seed={rec.studentEmail} size="sm" />
                      {rec.status === 'late' ? (
                        <Clock className="w-4 h-4 text-late shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-lime shrink-0" />
                      )}
                      <span className="font-semibold text-[15px] text-bar-ink truncate">
                        {rec.studentName}
                      </span>
                    </div>
                    <StatusBadge status={rec.status} />
                  </div>
                ))}
              </div>
            )}
          </BentoCard>

          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={onCopyPayload} className="flex-1 min-w-[160px]">
              <Copy className="w-4 h-4" />
              <span>{t.attendance.copyQrPayload}</span>
            </Button>
            <Button
              variant="lime"
              disabled={busy}
              onClick={onRequestCloseSession}
              className="flex-1 min-w-[220px]"
            >
              {t.attendance.closeAndFinalize}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
