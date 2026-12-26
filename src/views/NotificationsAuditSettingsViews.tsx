import React, { useMemo, useState } from 'react';
import { Bell, CheckCheck, ClipboardList, Languages, Moon, Search, Shield, Sun } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useTheme } from '../contexts/ThemeContext';
import { markNotificationRead, saveSystemSettings, updateUserAccount } from '../lib/firestoreService';
import type { NavTab } from '../types/models';
import {
  BentoCard,
  Button,
  EmptyState,
  ErrorBanner,
  Input,
  LoadingSkeleton,
  PaginationBar,
  PartialDataBanner,
  Textarea,
  useToast,
} from '../components/ui/DesignSystem';

export const NotificationsView: React.FC<{ onNavigate: (tab: NavTab) => void }> = ({ onNavigate }) => {
  const { isDemoMode } = useAuth();
  const { data, loading, error, partialFlags, loadingMore, loadMore, refresh, patchLiveData } = useData();
  const { t } = useLanguage();
  const [markingAll, setMarkingAll] = useState(false);

  const unreadList = useMemo(() => data.notifications.filter((n) => !n.read), [data.notifications]);

  const handleMarkRead = async (id: string) => {
    patchLiveData((p) => ({
      ...p,
      notifications: p.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
    if (!isDemoMode) {
      await markNotificationRead(id);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadList.length === 0) return;
    setMarkingAll(true);
    try {
      patchLiveData((p) => ({
        ...p,
        notifications: p.notifications.map((n) => ({ ...n, read: true })),
      }));
      if (!isDemoMode) {
        await Promise.all(unreadList.map((n) => markNotificationRead(n.id)));
      }
    } finally {
      setMarkingAll(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={4} />;

  return (
    <div className="space-y-4">
      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      <PartialDataBanner
        count={data.notifications.length}
        label={t.nav.notifications}
        hasMore={partialFlags.notifications}
        loading={loadingMore.notifications}
        onLoadMore={() => void loadMore('notifications')}
      />

      {unreadList.length > 0 && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-[14px] font-semibold text-ink-muted tabular-nums">
            {unreadList.length} {t.common.unread}
          </p>
          <Button variant="secondary" size="sm" disabled={markingAll} onClick={() => void handleMarkAllRead()}>
            <CheckCheck className="w-4 h-4" />
            <span>{t.notifications.markAllRead}</span>
          </Button>
        </div>
      )}

      {data.notifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="w-6 h-6" />}
          title={t.notifications.noAlertsTitle}
          description={t.notifications.noAlertsDesc}
        />
      ) : (
        <div className="space-y-3">
          {data.notifications.map((n) => (
            <BentoCard
              key={n.id}
              variant={!n.read ? 'hero' : 'default'}
              className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                !n.read ? 'bg-violet-soft/45' : 'opacity-85'
              }`}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold text-[16px] text-ink">{n.title}</p>
                  {!n.read && (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[13px] font-bold bg-violet text-white">
                      {t.common.unread}
                    </span>
                  )}
                </div>
                <p className="text-[15px] text-ink-muted">{n.body}</p>
                <p className="text-[14px] text-ink-muted tabular-nums">{n.createdAt}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {n.linkTab && (
                  <Button variant="secondary" size="sm" onClick={() => onNavigate(n.linkTab!)}>
                    {t.common.open}
                  </Button>
                )}
                {!n.read && (
                  <Button size="sm" onClick={() => void handleMarkRead(n.id)}>
                    {t.notifications.markRead}
                  </Button>
                )}
              </div>
            </BentoCard>
          ))}
        </div>
      )}
    </div>
  );
};

const AUDIT_PAGE_SIZE = 15;

export const AuditLogView: React.FC = () => {
  const { profile } = useAuth();
  const { data, loading, error, partialFlags, loadingMore, loadMore, refresh } = useData();
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.auditLogs.filter(
      (log) =>
        !q ||
        log.action.toLowerCase().includes(q) ||
        log.actorEmail.toLowerCase().includes(q) ||
        log.targetCollection.toLowerCase().includes(q) ||
        (log.reason ?? '').toLowerCase().includes(q)
    );
  }, [data.auditLogs, search]);

  if (!profile || profile.role !== 'admin') {
    return <ErrorBanner message={t.audit.restrictedError} />;
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / AUDIT_PAGE_SIZE));
  const paged = filtered.slice((page - 1) * AUDIT_PAGE_SIZE, page * AUDIT_PAGE_SIZE);

  return (
    <div className="space-y-5">
      <BentoCard variant="hero" className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-[20px] font-extrabold">{t.audit.title}</h2>
          <p className="text-[14px] text-ink-muted">{t.audit.subtitle}</p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t.audit.searchPlaceholder}
            className="w-full min-h-[44px] pl-10 pr-3 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] placeholder:text-ink-muted/70"
          />
        </div>
      </BentoCard>

      {error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      <PartialDataBanner
        count={data.auditLogs.length}
        label={t.nav.audit}
        hasMore={partialFlags.auditLogs}
        loading={loadingMore.auditLogs}
        onLoadMore={() => void loadMore('auditLogs')}
      />
      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : paged.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="w-6 h-6" />}
          title={t.audit.noEntriesTitle}
          description={search.trim() ? t.audit.noEntriesMatchDesc : t.audit.noEntriesDefaultDesc}
          action={
            search.trim() ? (
              <Button variant="secondary" size="sm" onClick={() => setSearch('')}>
                {t.attendance.clearSearch}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <BentoCard className="p-4 sm:p-5 space-y-3">
          {paged.map((log) => (
            <div
              key={log.id}
              className="p-3.5 rounded-[14px] border border-line bg-surface-subtle space-y-1.5 text-[14px]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-violet-ink">{log.action}</span>
                <span className="text-[14px] text-ink-muted tabular-nums">{log.createdAt}</span>
              </div>
              <p className="text-ink-muted">
                <strong className="text-ink">{log.actorEmail}</strong> ({log.actorRole}) →{' '}
                <code className="text-ink">
                  {log.targetCollection}/{log.targetId}
                </code>
              </p>
              {(log.oldValue || log.newValue) && (
                <p className="text-[14px] text-ink-muted break-all">
                  {log.oldValue ? `${t.audit.oldPrefix}: ${log.oldValue} · ` : ''}
                  {log.newValue ? `${t.audit.newPrefix}: ${log.newValue}` : ''}
                </p>
              )}
              {log.reason && (
                <p className="text-[14px] font-semibold text-late-ink">
                  {t.audit.reasonPrefix}: {log.reason}
                </p>
              )}
            </div>
          ))}
          <PaginationBar page={page} totalPages={totalPages} totalItems={filtered.length} onPageChange={setPage} />
        </BentoCard>
      )}
    </div>
  );
};

export const SettingsView: React.FC = () => {
  const { profile, isDemoMode, updateOwnPreferences } = useAuth();
  const { data, refreshScope, mutateDemo, serverTime } = useData();
  const { lang, setLang, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { pushToast } = useToast();

  const [displayName, setDisplayName] = useState(profile?.name ?? '');
  const [threshold, setThreshold] = useState(String(data.settings.lowAttendanceThreshold));
  const [retentionDays, setRetentionDays] = useState(String(data.settings.retentionDays));
  const [privacyEn, setPrivacyEn] = useState(data.settings.privacyNoticeEn);
  const [privacyKm, setPrivacyKm] = useState(data.settings.privacyNoticeKm);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  if (!profile) return null;

  const isAdmin = profile.role === 'admin';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    if (isAdmin && displayName.trim().length < 2) {
      setErrMsg(t.settings.displayNameMinError);
      return;
    }
    setBusy(true);
    try {
      await updateOwnPreferences({ preferredLanguage: lang, theme });
      if (isAdmin && displayName.trim() !== profile.name && !isDemoMode) {
        await updateUserAccount(profile, profile, { name: displayName.trim() });
      }
      pushToast({ message: t.settings.profileSaved, tone: 'success' });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSystemSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    const nextSettings = {
      lowAttendanceThreshold: Math.max(50, Math.min(100, Number(threshold) || 80)),
      retentionDays: Math.max(90, Math.min(3650, Number(retentionDays) || 1095)),
      privacyNoticeEn: privacyEn.trim(),
      privacyNoticeKm: privacyKm.trim(),
      updatedAt: serverTime.iso,
      updatedByUid: profile.uid,
    };
    setBusy(true);
    try {
      if (isDemoMode) {
        mutateDemo((p) => ({ ...p, settings: nextSettings }));
      } else {
        await saveSystemSettings(profile, nextSettings, data.settings);
        await refreshScope(['settings', 'auditLogs']);
      }
      pushToast({ message: t.settings.policySaved, tone: 'success' });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {errMsg && <ErrorBanner message={errMsg} />}

      <div className="grid md:grid-cols-2 gap-6">
        <BentoCard className="p-5 space-y-4">
          <h2 className="font-display text-[19px] font-bold">{t.settings.profileTitle}</h2>
          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
            <Input
              label={t.settings.displayNameLabel}
              value={isAdmin ? displayName : profile.name}
              disabled={!isAdmin}
              onChange={(e) => setDisplayName(e.target.value)}
            />
            {!isAdmin && (
              <p className="text-[13px] text-ink-muted -mt-2">{t.settings.nameManagedByAdmin}</p>
            )}
            <Input label={t.settings.verifiedEmailLabel} value={profile.email} disabled />
            <Input label={t.settings.assignedRoleLabel} value={t.roles[profile.role]} disabled />
            <Button type="submit" disabled={busy}>
              {t.common.save}
            </Button>
          </form>
        </BentoCard>

        <BentoCard className="p-5 space-y-4">
          <h2 className="font-display text-[19px] font-bold">{t.settings.preferencesTitle}</h2>
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-[14px] border border-line bg-surface-subtle">
              <div>
                <p className="font-semibold text-[15px] text-ink">{t.common.languageLabel}</p>
                <p className="text-[14px] text-ink-muted">{lang === 'en' ? 'English' : 'ភាសាខ្មែរ (Khmer)'}</p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setLang(lang === 'en' ? 'km' : 'en')}>
                <Languages className="w-4 h-4" />
                <span>{lang === 'en' ? t.settings.switchToKm : t.settings.switchToEn}</span>
              </Button>
            </div>

            <div className="flex items-center justify-between gap-3 p-3.5 rounded-[14px] border border-line bg-surface-subtle">
              <div>
                <p className="font-semibold text-[15px] text-ink">{t.common.themeLabel}</p>
                <p className="text-[14px] text-ink-muted">{theme === 'dark' ? t.common.darkMode : t.common.lightMode}</p>
              </div>
              <Button variant="secondary" size="sm" onClick={toggleTheme}>
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                <span>{theme === 'dark' ? t.common.lightMode : t.common.darkMode}</span>
              </Button>
            </div>
          </div>
        </BentoCard>
      </div>

      {/* Plain-Language Privacy Notice & Data Retention */}
      <BentoCard variant="hero" className="p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Shield className="w-5 h-5 text-violet-ink" />
          <h2 className="font-display text-[19px] font-bold">{t.settings.privacyTitle}</h2>
        </div>
        <p className="text-[15px] text-ink-muted leading-relaxed">
          {lang === 'km' ? data.settings.privacyNoticeKm : data.settings.privacyNoticeEn}
        </p>
        <div className="flex flex-wrap gap-6 pt-2 text-[14px] font-semibold text-ink-muted">
          <span>
            {t.settings.thresholdLabel}:{' '}
            <strong className="text-ink tabular-nums">{data.settings.lowAttendanceThreshold}%</strong>
          </span>
          <span>
            {t.settings.retentionLabel}:{' '}
            <strong className="text-ink tabular-nums">
              {data.settings.retentionDays} {t.settings.days}
            </strong>
          </span>
        </div>

        {profile.role === 'admin' && (
          <form
            onSubmit={(e) => void handleSaveSystemSettings(e)}
            className="pt-4 mt-4 border-t border-line space-y-4"
          >
            <h3 className="font-display text-[17px] font-bold">{t.settings.adminPolicyTitle}</h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <Input
                label={t.settings.thresholdInputLabel}
                type="number"
                min={50}
                max={100}
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
              />
              <Input
                label={t.settings.retentionInputLabel}
                type="number"
                min={90}
                max={3650}
                value={retentionDays}
                onChange={(e) => setRetentionDays(e.target.value)}
              />
            </div>
            <Textarea
              label={t.settings.privacyEnLabel}
              value={privacyEn}
              onChange={(e) => setPrivacyEn(e.target.value)}
            />
            <Textarea
              label={t.settings.privacyKmLabel}
              value={privacyKm}
              onChange={(e) => setPrivacyKm(e.target.value)}
            />
            <Button type="submit" disabled={busy}>
              {t.settings.savePolicyBtn}
            </Button>
          </form>
        )}
      </BentoCard>
    </div>
  );
};
