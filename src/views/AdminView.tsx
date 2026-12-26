import React, { useState } from 'react';
import {
  BookOpen,
  Building2,
  DatabaseBackup,
  FileSpreadsheet,
  GraduationCap,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import { AcademicStructurePanel } from '../components/admin/AcademicStructurePanel';
import { BackupRestorePanel } from '../components/admin/BackupRestorePanel';
import { ClassesEnrolmentsPanel } from '../components/admin/ClassesEnrolmentsPanel';
import { CsvImportPanel } from '../components/admin/CsvImportPanel';
import { UsersInvitesPanel } from '../components/admin/UsersInvitesPanel';
import {
  ErrorBanner,
  LoadingSkeleton,
  SegmentedControl,
  type SegmentedOption,
} from '../components/ui/DesignSystem';

type AdminTab = 'users' | 'departments' | 'subjects' | 'classes' | 'enrolments' | 'csv' | 'backup';

export const AdminView: React.FC = () => {
  const { profile } = useAuth();
  const { data, loading, error, refresh } = useData();
  const { t } = useLanguage();

  const [tab, setTab] = useState<AdminTab>('users');
  const [actionError, setActionError] = useState<string | null>(null);

  if (!profile || profile.role !== 'admin') {
    return <ErrorBanner message={t.admin.restrictedError} />;
  }

  const tabOptions: Array<SegmentedOption<AdminTab>> = [
    { value: 'users', label: t.admin.tabUsers, count: data.users.length, icon: <Users className="w-4 h-4" /> },
    { value: 'departments', label: t.admin.tabDepartments, count: data.departments.length, icon: <Building2 className="w-4 h-4" /> },
    { value: 'subjects', label: t.admin.tabSubjects, count: data.subjects.length, icon: <BookOpen className="w-4 h-4" /> },
    { value: 'classes', label: t.admin.tabClasses, count: data.classes.length, icon: <GraduationCap className="w-4 h-4" /> },
    { value: 'enrolments', label: t.admin.tabEnrolments, count: data.enrolments.length, icon: <UserCheck className="w-4 h-4" /> },
    { value: 'csv', label: t.admin.tabCsv, icon: <FileSpreadsheet className="w-4 h-4" /> },
    { value: 'backup', label: t.admin.tabBackup, icon: <DatabaseBackup className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-6">
      <SegmentedControl
        options={tabOptions}
        value={tab}
        onChange={(next) => {
          setTab(next);
          setActionError(null);
        }}
        ariaLabel={t.nav.admin}
      />

      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {actionError && <ErrorBanner message={actionError} />}

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <>
          {tab === 'users' && <UsersInvitesPanel onError={setActionError} />}
          {tab === 'departments' && <AcademicStructurePanel mode="departments" onError={setActionError} />}
          {tab === 'subjects' && <AcademicStructurePanel mode="subjects" onError={setActionError} />}
          {tab === 'classes' && <ClassesEnrolmentsPanel mode="classes" onError={setActionError} />}
          {tab === 'enrolments' && <ClassesEnrolmentsPanel mode="enrolments" onError={setActionError} />}
          {tab === 'csv' && <CsvImportPanel onError={setActionError} />}
          {tab === 'backup' && <BackupRestorePanel onError={setActionError} />}
        </>
      )}
    </div>
  );
};
