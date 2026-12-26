import React, { type ComponentType, Suspense, lazy, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { DataProvider } from './contexts/DataContext';
import { LanguageProvider } from './contexts/LanguageContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { AppShell } from './components/layout/AppShell';
import { ErrorBoundary, LoadingSkeleton, ToastProvider } from './components/ui/DesignSystem';
import type { NavTab } from './types/models';

const CHUNK_RELOAD_KEY = 'rollcall_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 10_000;

function isDynamicImportError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('Loading chunk')
  );
}

// Matches React.lazy's own generic constraint so view prop types infer cleanly
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      return await importer();
    } catch (firstErr) {
      if (!isDynamicImportError(firstErr)) throw firstErr;
      await new Promise((resolve) => window.setTimeout(resolve, 400));
      try {
        return await importer();
      } catch (secondErr) {
        if (isDynamicImportError(secondErr)) {
          try {
            const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) ?? '0');
            if (Date.now() - lastReload > CHUNK_RELOAD_COOLDOWN_MS) {
              sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
              window.location.reload();
              return await new Promise<{ default: T }>(() => {});
            }
          } catch {
            // Storage unavailable; fall through to ErrorBoundary
          }
        }
        throw secondErr;
      }
    }
  });
}

const AdminView = lazyWithRetry(() => import('./views/AdminView').then((m) => ({ default: m.AdminView })));
const AttendanceView = lazyWithRetry(() =>
  import('./views/AttendanceView').then((m) => ({ default: m.AttendanceView }))
);
const AuthGateView = lazyWithRetry(() =>
  import('./views/AuthGateView').then((m) => ({ default: m.AuthGateView }))
);
const DashboardView = lazyWithRetry(() =>
  import('./views/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const LeaveView = lazyWithRetry(() => import('./views/LeaveView').then((m) => ({ default: m.LeaveView })));
const AuditLogView = lazyWithRetry(() =>
  import('./views/NotificationsAuditSettingsViews').then((m) => ({ default: m.AuditLogView }))
);
const NotificationsView = lazyWithRetry(() =>
  import('./views/NotificationsAuditSettingsViews').then((m) => ({ default: m.NotificationsView }))
);
const SettingsView = lazyWithRetry(() =>
  import('./views/NotificationsAuditSettingsViews').then((m) => ({ default: m.SettingsView }))
);
const ReportsView = lazyWithRetry(() =>
  import('./views/ReportsView').then((m) => ({ default: m.ReportsView }))
);
const StudentCheckInView = lazyWithRetry(() =>
  import('./views/StudentCheckInView').then((m) => ({ default: m.StudentCheckInView }))
);
const StudentProfileView = lazyWithRetry(() =>
  import('./views/StudentProfileView').then((m) => ({ default: m.StudentProfileView }))
);
const TimetableView = lazyWithRetry(() =>
  import('./views/TimetableView').then((m) => ({ default: m.TimetableView }))
);

const ViewFallback: React.FC = () => (
  <div className="p-4 sm:p-6 max-w-5xl mx-auto">
    <LoadingSkeleton rows={5} />
  </div>
);

const AuthenticatedApp: React.FC = () => {
  const { accessState, profile } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [focusedSessionId, setFocusedSessionId] = useState<string | null>(null);

  if (accessState !== 'authorized' || !profile) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <AuthGateView />
      </Suspense>
    );
  }

  const handleNavigate = (tab: NavTab, sessionId?: string) => {
    if (sessionId) setFocusedSessionId(sessionId);
    setActiveTab(tab);
  };

  return (
    <AppShell activeTab={activeTab} onSelectTab={(tab) => setActiveTab(tab)}>
      <ErrorBoundary inline screenName={activeTab} resetKey={activeTab}>
        <Suspense fallback={<ViewFallback />}>
          {activeTab === 'dashboard' && <DashboardView onNavigate={handleNavigate} />}
          {activeTab === 'attendance' && <AttendanceView initialSessionId={focusedSessionId} />}
          {activeTab === 'checkin' && <StudentCheckInView />}
          {activeTab === 'timetable' && <TimetableView />}
          {activeTab === 'leave' && <LeaveView />}
          {activeTab === 'reports' && <ReportsView />}
          {activeTab === 'students' && <StudentProfileView />}
          {activeTab === 'admin' && <AdminView />}
          {activeTab === 'audit' && <AuditLogView />}
          {activeTab === 'notifications' && <NotificationsView onNavigate={(tab) => setActiveTab(tab)} />}
          {activeTab === 'settings' && <SettingsView />}
        </Suspense>
      </ErrorBoundary>
    </AppShell>
  );
};

export function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <LanguageProvider>
          <ToastProvider>
            <AuthProvider>
              <DataProvider>
                <AuthenticatedApp />
              </DataProvider>
            </AuthProvider>
          </ToastProvider>
        </LanguageProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
