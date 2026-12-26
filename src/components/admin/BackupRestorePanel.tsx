import React, { useState } from 'react';
import { DatabaseBackup } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { exportFullCollegeBackup } from '../../lib/firestoreService';
import { BentoCard, Button, useToast } from '../ui/DesignSystem';

export const BackupRestorePanel: React.FC<{
  onError: (msg: string | null) => void;
}> = ({ onError }) => {
  const { profile, isDemoMode } = useAuth();
  const { data, refresh, serverTime } = useData();
  const { t } = useLanguage();
  const { pushToast } = useToast();
  const [busy, setBusy] = useState(false);

  if (!profile) return null;

  const handleFullBackupExport = async () => {
    onError(null);
    setBusy(true);
    try {
      const payload = {
        users: data.users,
        invites: data.invites,
        departments: data.departments,
        subjects: data.subjects,
        academicYears: data.academicYears,
        semesters: data.semesters,
        rooms: data.rooms,
        holidays: data.holidays,
        classes: data.classes,
        enrolments: data.enrolments,
        timetableEntries: data.timetableEntries,
        sessions: data.sessions,
        records: data.records,
        leaveRequests: data.leaveRequests,
        settings: data.settings,
      };
      if (isDemoMode) {
        const blob = new Blob(
          [JSON.stringify({ demoBackup: true, exportedAt: serverTime.iso, collections: payload }, null, 2)],
          { type: 'application/json' }
        );
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `rollcall-demo-backup-${serverTime.date}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } else {
        await exportFullCollegeBackup(profile, payload);
        await refresh();
      }
      pushToast({ message: t.admin.backupDownloadedSuccess, tone: 'success' });
    } catch (err) {
      onError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <BentoCard variant="hero" className="p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-[19px] font-bold">{t.admin.backupTitle}</h2>
        <p className="text-[15px] text-ink-muted leading-relaxed">{t.admin.backupDesc}</p>
        <Button onClick={() => void handleFullBackupExport()} disabled={busy}>
          <DatabaseBackup className="w-4 h-4" />
          <span>{t.admin.downloadBackup}</span>
        </Button>
      </BentoCard>

      <BentoCard className="p-5 sm:p-6 space-y-3">
        <h2 className="font-display text-[19px] font-bold">{t.admin.restoreTitle}</h2>
        <ol className="list-decimal pl-5 space-y-2.5 text-[15px] text-ink-muted leading-relaxed">
          {t.admin.restoreSteps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      </BentoCard>
    </div>
  );
};
