import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { AttendanceSession, ClassSection, Holiday, UserProfile } from '../../types/models';
import { Button, ConfirmDialog, Input, Modal, Select, Textarea } from '../ui/DesignSystem';

export interface StartSessionFormState {
  classId: string;
  date: string;
  startTime: string;
  endTime: string;
  isMakeup: boolean;
  holidayReason: string;
}

export const SessionActionsModals: React.FC<{
  classes: ClassSection[];
  selectedHoliday: Holiday | undefined;
  activeSession: AttendanceSession | null;
  availableLecturersForSub: UserProfile[];
  liveCounts: { present: number; late: number; absent: number; leave: number; unmarked: number };
  qrCheckedInCount: number;
  isMonitor: boolean;
  busy: boolean;
  startOpen: boolean;
  startForm: StartSessionFormState;
  onStartFormChange: (next: StartSessionFormState) => void;
  onCloseStart: () => void;
  onSubmitStart: (e: React.FormEvent) => void;
  cancelOpen: boolean;
  cancelReason: string;
  onCancelReasonChange: (val: string) => void;
  onCloseCancel: () => void;
  onSubmitCancel: (e: React.FormEvent) => void;
  subOpen: boolean;
  subLecturerUid: string;
  onSubLecturerUidChange: (val: string) => void;
  onCloseSub: () => void;
  onSubmitSub: (e: React.FormEvent) => void;
  submitConfirmOpen: boolean;
  onCloseSubmitConfirm: () => void;
  onConfirmSubmit: () => void;
  closeQrConfirmOpen: boolean;
  onCloseQrConfirm: () => void;
  onConfirmCloseQr: () => void;
}> = ({
  classes,
  selectedHoliday,
  activeSession,
  availableLecturersForSub,
  liveCounts,
  qrCheckedInCount,
  isMonitor,
  busy,
  startOpen,
  startForm,
  onStartFormChange,
  onCloseStart,
  onSubmitStart,
  cancelOpen,
  cancelReason,
  onCancelReasonChange,
  onCloseCancel,
  onSubmitCancel,
  subOpen,
  subLecturerUid,
  onSubLecturerUidChange,
  onCloseSub,
  onSubmitSub,
  submitConfirmOpen,
  onCloseSubmitConfirm,
  onConfirmSubmit,
  closeQrConfirmOpen,
  onCloseQrConfirm,
  onConfirmCloseQr,
}) => {
  const { t } = useLanguage();

  return (
    <>
      {/* Start Session Modal */}
      <Modal open={startOpen} onClose={onCloseStart} title={t.attendance.startSession}>
        <form onSubmit={onSubmitStart} className="space-y-4">
          <Select
            label={t.attendance.classLabel}
            required
            value={startForm.classId}
            onChange={(e) => onStartFormChange({ ...startForm, classId: e.target.value })}
          >
            <option value="">{t.attendance.selectClass}</option>
            {classes
              .filter((c) => !c.archived)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
          </Select>

          <Input
            label={t.attendance.sessionDateLabel}
            type="date"
            required
            value={startForm.date}
            onChange={(e) => onStartFormChange({ ...startForm, date: e.target.value })}
          />

          <div className="grid grid-cols-2 gap-3">
            <Input
              label={t.attendance.startTimeLabel}
              type="time"
              required
              value={startForm.startTime}
              onChange={(e) => onStartFormChange({ ...startForm, startTime: e.target.value })}
            />
            <Input
              label={t.attendance.endTimeLabel}
              type="time"
              required
              value={startForm.endTime}
              onChange={(e) => onStartFormChange({ ...startForm, endTime: e.target.value })}
            />
          </div>

          <label className="flex items-center gap-2.5 text-[15px] font-medium cursor-pointer min-h-[44px]">
            <input
              type="checkbox"
              checked={startForm.isMakeup}
              onChange={(e) => onStartFormChange({ ...startForm, isMakeup: e.target.checked })}
              className="w-5 h-5 accent-violet"
            />
            <span>{t.attendance.makeupSession}</span>
          </label>

          {selectedHoliday && (
            <div className="p-4 rounded-[14px] bg-late-soft border border-late/35 space-y-2.5">
              <div className="flex items-start gap-2 text-late-ink text-[14px] font-semibold">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-late" />
                <span>
                  {selectedHoliday.name} ({selectedHoliday.date}) — {t.attendance.holidayWarning}
                </span>
              </div>
              <Textarea
                label={t.attendance.holidayReasonLabel}
                required
                value={startForm.holidayReason}
                onChange={(e) => onStartFormChange({ ...startForm, holidayReason: e.target.value })}
                placeholder={t.attendance.holidayReasonPlaceholder}
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={onCloseStart}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {isMonitor ? t.attendance.createDraftSession : t.attendance.openSessionBtn}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Cancel Class Modal */}
      <Modal open={cancelOpen} onClose={onCloseCancel} title={t.attendance.cancelClass}>
        <form onSubmit={onSubmitCancel} className="space-y-4">
          <Textarea
            label={t.attendance.cancelReasonLabel}
            required
            value={cancelReason}
            onChange={(e) => onCancelReasonChange(e.target.value)}
            placeholder={t.attendance.cancelReasonPlaceholder}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onCloseCancel}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="danger" disabled={busy}>
              {t.attendance.confirmCancellation}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Assign Substitute Modal */}
      <Modal open={subOpen} onClose={onCloseSub} title={t.attendance.assignSubstitute}>
        <form onSubmit={onSubmitSub} className="space-y-4">
          <p className="text-[14px] text-ink-muted">{t.attendance.substituteHelp}</p>
          <Select
            label={t.attendance.assignSubstitute}
            value={subLecturerUid}
            onChange={(e) => onSubLecturerUidChange(e.target.value)}
          >
            <option value="">{t.attendance.substituteNone}</option>
            {availableLecturersForSub.map((l) => (
              <option key={l.uid} value={l.uid}>
                {l.name} ({l.email})
              </option>
            ))}
          </Select>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onCloseSub}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.attendance.saveSubstitute}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={submitConfirmOpen}
        title={t.attendance.confirmAndSubmit}
        message={t.attendance.submitConfirmMessage
          .replace('{className}', activeSession?.className ?? '')
          .replace('{present}', String(liveCounts.present))
          .replace('{late}', String(liveCounts.late))
          .replace('{absent}', String(liveCounts.absent))
          .replace('{leave}', String(liveCounts.leave))
          .replace('{unmarked}', String(liveCounts.unmarked))}
        confirmLabel={t.attendance.confirmAndSubmit}
        busy={busy}
        onCancel={onCloseSubmitConfirm}
        onConfirm={onConfirmSubmit}
      />

      <ConfirmDialog
        open={closeQrConfirmOpen}
        title={t.attendance.closeAndFinalize}
        message={t.attendance.closeQrConfirmMessage
          .replace('{className}', activeSession?.className ?? '')
          .replace('{count}', String(qrCheckedInCount))}
        confirmLabel={t.attendance.closeSessionFinalizeBtn}
        busy={busy}
        onCancel={onCloseQrConfirm}
        onConfirm={onConfirmCloseQr}
      />
    </>
  );
};
