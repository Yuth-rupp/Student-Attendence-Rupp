import React, { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Download, HelpCircle, Search, WifiOff } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import type { UserRole } from '../../types/models';
import { Modal } from './Feedback';
import { Button } from './Primitives';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  count?: number;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className = '',
}: {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-surface-subtle border border-line max-w-full ${className}`}
    >
      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(opt.value)}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-full text-[14px] font-semibold inline-flex items-center gap-1.5 transition-all duration-150 cursor-pointer whitespace-nowrap active:scale-[0.97] ${
              isActive
                ? 'bg-violet text-white rc-shadow-card'
                : 'text-ink-muted hover:text-ink hover:bg-surface/70'
            }`}
          >
            {opt.icon}
            <span>{opt.label}</span>
            {typeof opt.count === 'number' && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[12px] font-bold tabular-nums leading-none ${
                  isActive ? 'bg-white/20 text-white' : 'bg-surface text-ink-muted border border-line'
                }`}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export const PaginationBar: React.FC<{
  page: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (page: number) => void;
}> = ({ page, totalPages, totalItems, onPageChange }) => {
  const { t } = useLanguage();
  if (totalPages <= 1) return null;
  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-line">
      <p className="text-[14px] text-ink-muted tabular-nums">
        {t.common.page} {page} {t.common.of} {totalPages} ({totalItems})
      </p>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          {t.common.previous}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          {t.common.next}
        </Button>
      </div>
    </div>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { t } = useLanguage();
  if (isOnline) return null;
  return (
    <div
      role="status"
      className="no-print flex items-center justify-center gap-2 px-4 py-2.5 bg-late text-white text-[14px] font-semibold"
    >
      <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{t.common.offlineBanner}</span>
    </div>
  );
};

export const PWAInstallButton: React.FC = () => {
  const { canInstall, install } = usePWAInstall();
  const { t } = useLanguage();
  if (!canInstall) return null;
  return (
    <Button variant="secondary" size="sm" onClick={() => void install()}>
      <Download className="w-4 h-4" />
      <span className="hidden sm:inline">{t.common.installApp}</span>
    </Button>
  );
};

export const RoleGuideModal: React.FC<{
  open: boolean;
  role: UserRole;
  onClose: () => void;
}> = ({ open, role, onClose }) => {
  const { t } = useLanguage();
  const steps = t.guides[role];

  return (
    <Modal open={open} onClose={onClose} title={`${t.common.helpGuide} — ${t.roles[role]}`}>
      <div className="space-y-4">
        <div className="flex items-center gap-2.5 text-violet-ink font-semibold text-[15px]">
          <HelpCircle className="w-5 h-5 shrink-0 text-violet" />
          <span>{t.common.gettingStartedRole}</span>
        </div>
        <ol className="list-decimal pl-5 space-y-2.5 text-[15px] text-ink leading-relaxed">
          {steps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
        <div className="flex justify-end pt-2">
          <Button onClick={onClose}>{t.common.confirm}</Button>
        </div>
      </div>
    </Modal>
  );
};

export interface CommandPaletteItem {
  id: string;
  group: string;
  label: string;
  sublabel?: string;
  keywords?: string;
  icon?: ReactNode;
  onSelect: () => void;
}

export const CommandPalette: React.FC<{
  open: boolean;
  onClose: () => void;
  items: CommandPaletteItem[];
}> = ({ open, onClose, items }) => {
  const { t } = useLanguage();
  const [queryText, setQueryText] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQueryText('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return items.slice(0, 18);
    return items
      .filter((item) => {
        const hay = `${item.label} ${item.sublabel ?? ''} ${item.group} ${item.keywords ?? ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 20);
  }, [items, queryText]);

  useEffect(() => {
    setActiveIndex(0);
  }, [queryText]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, filtered, onClose, open]);

  if (!open) return null;

  const grouped = filtered.reduce<Array<{ group: string; items: Array<CommandPaletteItem & { flatIndex: number }> }>>(
    (acc, item, flatIndex) => {
      const existing = acc.find((g) => g.group === item.group);
      if (existing) existing.items.push({ ...item, flatIndex });
      else acc.push({ group: item.group, items: [{ ...item, flatIndex }] });
      return acc;
    },
    []
  );

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-ink/55 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-label={t.command.trigger}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-surface border border-line-strong rounded-[20px] rc-shadow-float overflow-hidden rc-animate-confirm">
        <div className="flex items-center gap-3 px-4 border-b border-line">
          <Search className="w-5 h-5 text-ink-muted shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder={t.command.placeholder}
            className="w-full min-h-[54px] bg-transparent text-ink text-[16px] placeholder:text-ink-muted/75 focus:outline-none"
          />
          <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-[8px] border border-line bg-surface-subtle text-[12px] font-semibold text-ink-muted shrink-0">
            Esc
          </kbd>
        </div>

        <div className="max-h-[56vh] overflow-y-auto p-2 space-y-2">
          {filtered.length === 0 ? (
            <p className="py-10 text-center text-[15px] text-ink-muted">{t.command.noResults}</p>
          ) : (
            grouped.map((section) => (
              <div key={section.group} className="space-y-1">
                <p className="px-3 pt-2 pb-1 text-[12px] font-bold text-ink-muted">{section.group}</p>
                {section.items.map((item) => {
                  const isActive = item.flatIndex === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(item.flatIndex)}
                      onClick={() => {
                        item.onSelect();
                        onClose();
                      }}
                      className={`w-full min-h-[46px] px-3 py-2 rounded-[12px] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                        isActive ? 'bg-violet text-white' : 'text-ink hover:bg-surface-subtle'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={isActive ? 'text-white' : 'text-violet-ink'}>{item.icon}</span>
                        <div className="min-w-0">
                          <p className="text-[15px] font-semibold truncate">{item.label}</p>
                          {item.sublabel && (
                            <p
                              className={`text-[13px] truncate ${
                                isActive ? 'text-white/80' : 'text-ink-muted'
                              }`}
                            >
                              {item.sublabel}
                            </p>
                          )}
                        </div>
                      </div>
                      {isActive && <CornerDownLeft className="w-4 h-4 shrink-0 text-white/80" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-line bg-surface-subtle/60 flex items-center justify-between text-[12px] font-medium text-ink-muted">
          <span>↑↓ {t.shortcuts.navigate} · ↵ {t.common.open}</span>
          <span>{t.command.hintEsc}</span>
        </div>
      </div>
    </div>
  );
};
