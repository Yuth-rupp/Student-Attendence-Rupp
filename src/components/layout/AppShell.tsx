import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  CalendarDays,
  CheckSquare,
  ClipboardList,
  Clock,
  Download,
  FileCheck2,
  FlaskConical,
  GraduationCap,
  HelpCircle,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  MoreHorizontal,
  QrCode,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTheme } from '../../contexts/ThemeContext';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import type { NavTab, UserRole } from '../../types/models';
import {
  Button,
  CommandPalette,
  type CommandPaletteItem,
  OfflineIndicator,
  RoleGuideModal,
} from '../ui/DesignSystem';

interface NavItem {
  id: NavTab;
  labelKey: keyof typeof import('../../i18n/translations').translations.en.nav;
  icon: React.FC<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', labelKey: 'dashboard', icon: LayoutDashboard, roles: ['admin', 'hod', 'lecturer', 'class_monitor', 'student'] },
  { id: 'attendance', labelKey: 'attendance', icon: CheckSquare, roles: ['admin', 'hod', 'lecturer', 'class_monitor'] },
  { id: 'checkin', labelKey: 'checkin', icon: QrCode, roles: ['student'] },
  { id: 'timetable', labelKey: 'timetable', icon: CalendarDays, roles: ['admin', 'hod', 'lecturer', 'class_monitor', 'student'] },
  { id: 'leave', labelKey: 'leave', icon: FileCheck2, roles: ['admin', 'hod', 'lecturer', 'student'] },
  { id: 'reports', labelKey: 'reports', icon: BarChart3, roles: ['admin', 'hod', 'lecturer'] },
  { id: 'students', labelKey: 'students', icon: Users, roles: ['admin', 'hod', 'lecturer'] },
  { id: 'admin', labelKey: 'admin', icon: ShieldCheck, roles: ['admin'] },
  { id: 'audit', labelKey: 'audit', icon: ClipboardList, roles: ['admin'] },
  { id: 'notifications', labelKey: 'notifications', icon: Bell, roles: ['admin', 'hod', 'lecturer', 'class_monitor', 'student'] },
  { id: 'settings', labelKey: 'settings', icon: Settings, roles: ['admin', 'hod', 'lecturer', 'class_monitor', 'student'] },
];

// Exactly 4 primary bottom-nav items per role; all remaining role pages live in the "More" sheet.
const MOBILE_PRIMARY_TABS: Record<UserRole, NavTab[]> = {
  admin: ['dashboard', 'attendance', 'timetable', 'admin'],
  hod: ['dashboard', 'attendance', 'timetable', 'leave'],
  lecturer: ['dashboard', 'attendance', 'timetable', 'leave'],
  class_monitor: ['dashboard', 'attendance', 'timetable', 'settings'],
  student: ['dashboard', 'checkin', 'timetable', 'leave'],
};

function formatShortDate(dateIso: string, hm: string, lang: 'en' | 'km'): string {
  try {
    const parsed = new Date(`${dateIso}T12:00:00+07:00`);
    if (Number.isNaN(parsed.getTime())) return `${dateIso} · ${hm}`;
    const formatted = new Intl.DateTimeFormat(lang === 'km' ? 'km-KH' : 'en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: 'Asia/Phnom_Penh',
    }).format(parsed);
    return `${formatted} · ${hm}`;
  } catch {
    return `${dateIso} · ${hm}`;
  }
}

export const AppShell: React.FC<{
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  children: React.ReactNode;
}> = ({ activeTab, onSelectTab, children }) => {
  const { profile, signOut, isDemoMode, switchDemoRole, exitDemoMode, updateOwnPreferences } = useAuth();
  const { data, serverTime } = useData();
  const { lang, setLang, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { canInstall, install } = usePWAInstall();

  const [guideOpen, setGuideOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const visibleNav = useMemo(
    () => (profile ? NAV_ITEMS.filter((item) => item.roles.includes(profile.role)) : []),
    [profile]
  );

  const { primaryMobileNav, overflowMobileNav } = useMemo(() => {
    if (!profile) return { primaryMobileNav: [] as NavItem[], overflowMobileNav: [] as NavItem[] };
    const primaryOrder = MOBILE_PRIMARY_TABS[profile.role];
    const primary = primaryOrder
      .map((id) => visibleNav.find((item) => item.id === id))
      .filter((item): item is NavItem => Boolean(item));
    const primarySet = new Set(primary.map((item) => item.id));
    const overflow = visibleNav.filter((item) => !primarySet.has(item.id));
    return { primaryMobileNav: primary, overflowMobileNav: overflow };
  }, [profile, visibleNav]);

  const unreadCount = useMemo(() => data.notifications.filter((n) => !n.read).length, [data.notifications]);

  const shortDateText = useMemo(
    () => formatShortDate(serverTime.date, serverTime.hm, lang),
    [serverTime.date, serverTime.hm, lang]
  );

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

  useEffect(() => {
    if (!menuOpen && !moreOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setMoreOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [menuOpen, moreOpen]);

  const commandItems = useMemo<CommandPaletteItem[]>(() => {
    if (!profile) return [];
    const items: CommandPaletteItem[] = [];

    for (const nav of visibleNav) {
      const Icon = nav.icon;
      items.push({
        id: `page-${nav.id}`,
        group: t.command.pagesGroup,
        label: t.nav[nav.labelKey],
        keywords: nav.id,
        icon: <Icon className="w-4 h-4 shrink-0" />,
        onSelect: () => {
          onSelectTab(nav.id);
          setMoreOpen(false);
          setMenuOpen(false);
        },
      });
    }

    if (profile.role !== 'student') {
      items.push({
        id: 'action-start-attendance',
        group: t.command.actionsGroup,
        label: t.command.startTodayClass,
        icon: <CheckSquare className="w-4 h-4 shrink-0" />,
        onSelect: () => onSelectTab('attendance'),
      });
    } else {
      items.push({
        id: 'action-scan-qr',
        group: t.command.actionsGroup,
        label: t.dashboard.scanToCheckIn,
        icon: <QrCode className="w-4 h-4 shrink-0" />,
        onSelect: () => onSelectTab('checkin'),
      });
    }

    items.push({
      id: 'action-toggle-theme',
      group: t.command.actionsGroup,
      label: t.command.toggleTheme,
      icon: theme === 'dark' ? <Sun className="w-4 h-4 shrink-0" /> : <Moon className="w-4 h-4 shrink-0" />,
      onSelect: () => toggleTheme(),
    });

    items.push({
      id: 'action-switch-lang',
      group: t.command.actionsGroup,
      label: t.command.switchLang,
      icon: <Languages className="w-4 h-4 shrink-0" />,
      onSelect: () => setLang(lang === 'en' ? 'km' : 'en'),
    });

    for (const cls of data.classes.slice(0, 12)) {
      items.push({
        id: `cls-${cls.id}`,
        group: t.command.classesGroup,
        label: `${cls.code} — ${cls.name}`,
        sublabel: cls.subjectName,
        keywords: cls.lecturerName,
        icon: <CalendarDays className="w-4 h-4 shrink-0" />,
        onSelect: () => onSelectTab(profile.role === 'student' ? 'timetable' : 'attendance'),
      });
    }

    if (['admin', 'hod', 'lecturer'].includes(profile.role)) {
      const seen = new Set<string>();
      for (const en of data.enrolments) {
        const em = en.studentEmail.toLowerCase();
        if (seen.has(em)) continue;
        seen.add(em);
        if (seen.size > 15) break;
        items.push({
          id: `st-${em}`,
          group: t.command.studentsGroup,
          label: en.studentName,
          sublabel: en.studentCode || em,
          keywords: em,
          icon: <Users className="w-4 h-4 shrink-0" />,
          onSelect: () => onSelectTab('students'),
        });
      }
    }

    return items;
  }, [data.classes, data.enrolments, lang, onSelectTab, profile, setLang, t, theme, toggleTheme, visibleNav]);

  if (!profile) return null;

  const activeItem = visibleNav.find((n) => n.id === activeTab) ?? visibleNav[0];
  const isOverflowActive = overflowMobileNav.some((item) => item.id === activeTab);

  const handleCloseGuide = () => {
    setGuideOpen(false);
    if (!profile.guideDismissed) {
      void updateOwnPreferences({ guideDismissed: true });
    }
  };

  const handleSelectNav = (tab: NavTab) => {
    onSelectTab(tab);
    setMoreOpen(false);
    setMenuOpen(false);
  };

  const roleSelectOptions = (
    <>
      <option value="admin" className="bg-surface text-ink">
        {t.roles.admin}
      </option>
      <option value="hod" className="bg-surface text-ink">
        {t.roles.hod}
      </option>
      <option value="lecturer" className="bg-surface text-ink">
        {t.roles.lecturer}
      </option>
      <option value="class_monitor" className="bg-surface text-ink">
        {t.roles.class_monitor}
      </option>
      <option value="student" className="bg-surface text-ink">
        {t.roles.student}
      </option>
    </>
  );

  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      <OfflineIndicator />

      {/* Slim one-line Demo Mode bar */}
      {isDemoMode && (
        <div
          role="region"
          aria-label={t.demoModeBanner}
          title={t.demoModeBanner}
          className="no-print sticky top-0 z-40 bg-bar-bg text-bar-ink min-h-[44px] px-3 sm:px-6 flex items-center justify-between gap-2 border-b border-white/10"
        >
          <div className="flex items-center gap-2 min-w-0 text-[14px]">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-lime text-lime-ink font-bold text-[12px] shrink-0">
              <FlaskConical className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {t.demoModeShort}
            </span>
            <span className="hidden md:inline text-bar-muted whitespace-nowrap truncate">
              {t.demoModeShortDesc}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <select
              id="demo-role-select"
              aria-label={t.demoRoleSwitch}
              value={profile.role}
              onChange={(e) => {
                const nextRole = e.target.value as UserRole;
                switchDemoRole(nextRole);
                handleSelectNav('dashboard');
              }}
              className="min-h-[36px] max-w-[165px] sm:max-w-[210px] px-3 rounded-full bg-white/10 hover:bg-white/15 text-bar-ink border border-white/15 text-[13px] font-semibold cursor-pointer"
            >
              {roleSelectOptions}
            </select>
            <button
              type="button"
              onClick={exitDemoMode}
              className="min-h-[36px] px-3 text-bar-ink hover:bg-white/15 rounded-full text-[13px] font-semibold whitespace-nowrap cursor-pointer transition-colors"
            >
              <span className="sm:hidden">{t.exitDemoShort}</span>
              <span className="hidden sm:inline">{t.exitDemo}</span>
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 flex min-h-0">
        {/* Desktop Refined Left Rail */}
        <aside className={`rc-side no-print hidden lg:flex lg:flex-col lg:w-64 shrink-0 bg-surface border-r border-line sticky self-start overflow-y-auto overscroll-contain ${isDemoMode ? 'top-[45px] h-[calc(100dvh-45px)]' : 'top-0 h-dvh'}`}>
          <div className="p-5 flex items-center gap-3 border-b border-line">
            <div className="w-10 h-10 rounded-[14px] bg-violet text-white flex items-center justify-center shrink-0 rc-shadow-card">
              <GraduationCap className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-[19px] font-extrabold text-ink truncate leading-tight">{t.appName}</p>
              <p className="text-[13px] font-medium text-ink-muted truncate">{t.roles[profile.role]}</p>
            </div>
          </div>

          <div className="px-3 pt-3">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="w-full min-h-[42px] px-3 rounded-[12px] bg-surface-subtle border border-line text-[13px] font-semibold text-ink-muted hover:text-ink flex items-center justify-between gap-2 cursor-pointer transition-colors whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t.command.trigger}</span>
              </span>
              <kbd className="px-1.5 py-0.5 rounded-[6px] bg-surface border border-line text-[11px] font-bold text-ink-muted">
                ⌘K
              </kbd>
            </button>
          </div>

          <nav aria-label="Primary navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-full text-[15px] font-semibold transition-all duration-150 cursor-pointer active:scale-[0.98] ${
                    isActive
                      ? 'bg-violet text-white rc-shadow-card'
                      : 'text-ink-muted hover:text-ink hover:bg-surface-subtle'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-5 h-5 shrink-0" />
                    <span className="truncate">{t.nav[item.labelKey]}</span>
                  </span>
                  {item.id === 'notifications' && unreadCount > 0 && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[12px] font-bold tabular-nums ${
                        isActive ? 'bg-white text-violet' : 'bg-absent text-white'
                      }`}
                    >
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-line space-y-3">
            <div className="p-3 rounded-[14px] bg-surface-subtle border border-line">
              <p className="text-[14px] font-bold text-ink truncate">{profile.name}</p>
              <p className="text-[13px] text-ink-muted truncate">{profile.email}</p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => void signOut()} className="w-full">
              <LogOut className="w-4 h-4" />
              <span>{t.signOut}</span>
            </Button>
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Solid Sticky Top Header */}
          <header className={`rc-top no-print sticky ${isDemoMode ? 'top-[45px]' : 'top-0'} z-30 bg-surface border-b border-line px-3 sm:px-6 min-h-[58px] py-2 flex items-center justify-between gap-2`}>
            <div className="min-w-0 flex-1 flex items-center gap-3">
              <div className="lg:hidden w-9 h-9 rounded-[12px] bg-violet text-white flex items-center justify-center shrink-0">
                <GraduationCap className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="font-display text-[18px] sm:text-[21px] font-extrabold text-ink truncate leading-snug">
                  {activeItem ? t.nav[activeItem.labelKey] : t.appName}
                </h1>
                <div className="flex items-center gap-1.5 text-[13px] font-medium text-ink-muted tabular-nums">
                  <Clock className="w-3.5 h-3.5 text-violet shrink-0 hidden sm:inline" aria-hidden="true" />
                  <span className="whitespace-nowrap truncate">{shortDateText}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {/* Mobile/tablet Quick jump trigger only — desktop uses the left sidebar trigger */}
              <button
                type="button"
                onClick={() => setCmdOpen(true)}
                aria-label={t.command.trigger}
                className="lg:hidden min-w-[44px] min-h-[44px] px-3 flex items-center justify-center gap-2 rounded-full border border-line-strong bg-surface text-ink hover:bg-surface-subtle transition-colors cursor-pointer active:scale-[0.97]"
              >
                <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => handleSelectNav('notifications')}
                aria-label={t.nav.notifications}
                aria-current={activeTab === 'notifications' ? 'page' : undefined}
                className={`relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full border transition-all duration-150 cursor-pointer active:scale-[0.97] ${
                  activeTab === 'notifications'
                    ? 'bg-violet text-white border-violet'
                    : 'bg-surface/90 text-ink border-line-strong hover:bg-surface-subtle'
                }`}
              >
                <Bell className="w-5 h-5" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[20px] h-5 px-1 rounded-full bg-absent text-white text-[12px] font-bold flex items-center justify-center leading-none tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-label={t.common.menu}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full border transition-all duration-150 cursor-pointer active:scale-[0.97] ${
                    menuOpen
                      ? 'bg-violet-soft text-violet-ink border-violet'
                      : 'bg-surface/90 text-ink border-line-strong hover:bg-surface-subtle'
                  }`}
                >
                  {menuOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    aria-label={t.common.menu}
                    className="absolute right-0 mt-2 w-64 bg-surface border border-line-strong rounded-[18px] rc-shadow-float p-1.5 z-40 space-y-1 rc-animate-confirm"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setLang(lang === 'en' ? 'km' : 'en');
                        setMenuOpen(false);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-[12px] flex items-center justify-between gap-2 text-[14px] font-semibold text-ink hover:bg-surface-subtle cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <Languages className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
                        <span>{t.common.languageLabel}</span>
                      </span>
                      <span className="text-violet-ink font-bold">{lang === 'en' ? 'ភាសាខ្មែរ' : 'English'}</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        toggleTheme();
                        setMenuOpen(false);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-[12px] flex items-center justify-between gap-2 text-[14px] font-semibold text-ink hover:bg-surface-subtle cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        {theme === 'dark' ? (
                          <Sun className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
                        ) : (
                          <Moon className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
                        )}
                        <span>{t.common.themeLabel}</span>
                      </span>
                      <span className="text-ink-muted">
                        {theme === 'dark' ? t.common.lightMode : t.common.darkMode}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setGuideOpen(true);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-[12px] flex items-center gap-2.5 text-[14px] font-semibold text-ink hover:bg-surface-subtle cursor-pointer"
                    >
                      <HelpCircle className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
                      <span>{t.common.helpGuide}</span>
                    </button>

                    {canInstall && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          void install();
                        }}
                        className="w-full min-h-[44px] px-3 py-2 rounded-[12px] flex items-center gap-2.5 text-[14px] font-semibold text-violet-ink hover:bg-violet-soft cursor-pointer"
                      >
                        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{t.common.installApp}</span>
                      </button>
                    )}

                    <div className="pt-1 mt-1 border-t border-line lg:hidden">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          void signOut();
                        }}
                        className="w-full min-h-[44px] px-3 py-2 rounded-[12px] flex items-center gap-2.5 text-[14px] font-semibold text-absent-ink hover:bg-absent-soft cursor-pointer"
                      >
                        <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{t.signOut}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-32 lg:pb-8 max-w-7xl w-full mx-auto">
            {children}
          </main>
        </div>
      </div>

      {/* Solid Mobile Bottom Navigation Bar: 4 primary items + "More" */}
      <nav
        aria-label="Mobile bottom navigation"
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-line px-1.5 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] grid grid-cols-5 items-stretch gap-0.5"
      >
        {primaryMobileNav.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectNav(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[50px] flex flex-col items-center justify-center gap-0.5 px-1 rounded-[12px] transition-colors cursor-pointer active:scale-[0.96] ${
                isActive
                  ? 'bg-violet text-white font-bold'
                  : 'text-ink-muted font-medium hover:text-ink hover:bg-surface-subtle'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span className="text-[11px] leading-[1.3] whitespace-nowrap truncate max-w-full">
                {t.navShort[item.labelKey]}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMoreOpen((prev) => !prev)}
          aria-expanded={moreOpen}
          aria-haspopup="dialog"
          aria-label={t.navShort.more}
          className={`min-h-[50px] flex flex-col items-center justify-center gap-0.5 px-1 rounded-[12px] transition-colors cursor-pointer active:scale-[0.96] ${
            isOverflowActive || moreOpen
              ? 'bg-violet text-white font-bold'
              : 'text-ink-muted font-medium hover:text-ink hover:bg-surface-subtle'
          }`}
        >
          <MoreHorizontal className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span className="text-[11px] leading-[1.3] whitespace-nowrap truncate max-w-full">{t.navShort.more}</span>
        </button>
      </nav>

      {/* Mobile "More" Bottom Sheet with Drag Handle Pill */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-ink/55 backdrop-blur-[2px] flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label={t.common.morePages}
          onClick={(e) => {
            if (e.target === e.currentTarget) setMoreOpen(false);
          }}
        >
          <div className="w-full bg-surface border-t border-line-strong rounded-t-[24px] rc-shadow-float p-4 pb-[max(1rem,env(safe-area-inset-bottom))] max-h-[80vh] overflow-y-auto space-y-3 rc-animate-confirm">
            <div className="w-10 h-1.5 rounded-full bg-line-strong mx-auto mb-1" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-line">
              <h2 className="font-display text-[18px] font-bold text-ink">{t.common.morePages}</h2>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label={t.common.close}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-ink-muted hover:bg-surface-subtle cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-1">
              {overflowMobileNav.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full min-h-[48px] px-4 py-2.5 rounded-full flex items-center justify-between gap-3 text-[15px] font-semibold transition-colors cursor-pointer ${
                      isActive ? 'bg-violet text-white' : 'text-ink hover:bg-surface-subtle'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <span>{t.nav[item.labelKey]}</span>
                    </span>
                    {item.id === 'notifications' && unreadCount > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[13px] font-bold tabular-nums ${
                          isActive ? 'bg-white text-violet' : 'bg-absent text-white'
                        }`}
                      >
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-line flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[14px] font-bold text-ink truncate">{profile.name}</p>
                <p className="text-[14px] text-ink-muted truncate">{t.roles[profile.role]}</p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setMoreOpen(false);
                  void signOut();
                }}
              >
                <LogOut className="w-4 h-4" />
                <span>{t.signOut}</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} items={commandItems} />
      <RoleGuideModal open={guideOpen} role={profile.role} onClose={handleCloseGuide} />
    </div>
  );
};
