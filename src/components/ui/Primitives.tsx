import React, { type ReactNode } from 'react';

export function triggerHaptic(durationMs = 12): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(durationMs);
    }
  } catch {
    // Haptics are optional progressive enhancement on mobile devices
  }
}

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'danger' | 'success' | 'ghost' | 'lime';
    size?: 'lg' | 'md' | 'sm';
  }
> = ({ variant = 'primary', size = 'md', className = '', children, ...props }) => {
  const base =
    'inline-flex items-center justify-center gap-2 font-semibold rounded-[12px] transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed select-none active:scale-[0.97]';
  const sizing =
    size === 'sm'
      ? 'min-h-[44px] px-3.5 py-2 text-[14px]'
      : size === 'lg'
        ? 'min-h-[52px] px-6 py-3 text-[16px]'
        : 'min-h-[44px] px-4 py-2.5 text-[15px]';
  const styles: Record<string, string> = {
    primary: 'bg-violet hover:bg-violet-hover text-white border border-transparent rc-shadow-card',
    secondary: 'bg-surface border border-line-strong text-ink hover:bg-surface-subtle',
    danger: 'bg-absent hover:bg-absent-hover text-white border border-transparent',
    success: 'bg-present hover:bg-present-hover text-white border border-transparent',
    lime: 'bg-lime text-lime-ink border border-lime-border hover:brightness-95 rc-shadow-card',
    ghost: 'text-ink hover:bg-surface-subtle border border-transparent',
  };
  return (
    <button className={`${base} ${sizing} ${styles[variant]} ${className}`} {...props}>
      {children}
    </button>
  );
};

export const Input: React.FC<
  React.ComponentPropsWithRef<'input'> & { label?: string; error?: string; hint?: string }
> = ({ label, error, hint, id, className = '', ...props }) => {
  const inputId = id || (label ? `inp-${label.toLowerCase().replace(/[^a-z0-9]/g, '-')}` : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-[14px] font-semibold text-ink">
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={`w-full min-h-[44px] px-3.5 py-2 rounded-[12px] border bg-surface text-[16px] text-ink placeholder:text-ink-muted/70 transition-colors ${
          error ? 'border-absent' : 'border-line-strong focus:border-violet'
        } ${className}`}
        {...props}
      />
      {hint && !error && <p className="text-[14px] text-ink-muted">{hint}</p>}
      {error && <p className="text-[14px] font-medium text-absent-ink">{error}</p>}
    </div>
  );
};

export const Select: React.FC<
  React.SelectHTMLAttributes<HTMLSelectElement> & { label?: string; error?: string }
> = ({ label, error, id, className = '', children, ...props }) => {
  const selectId = id || (label ? `sel-${label.toLowerCase().replace(/[^a-z0-9]/g, '-')}` : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={selectId} className="block text-[14px] font-semibold text-ink">
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={`w-full min-h-[44px] px-3.5 py-2 rounded-[12px] border bg-surface text-[16px] text-ink transition-colors ${
          error ? 'border-absent' : 'border-line-strong focus:border-violet'
        } ${className}`}
        {...props}
      >
        {children}
      </select>
      {error && <p className="text-[14px] font-medium text-absent-ink">{error}</p>}
    </div>
  );
};

export const Textarea: React.FC<
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string; error?: string }
> = ({ label, error, id, className = '', ...props }) => {
  const areaId = id || (label ? `txt-${label.toLowerCase().replace(/[^a-z0-9]/g, '-')}` : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={areaId} className="block text-[14px] font-semibold text-ink">
          {label}
        </label>
      )}
      <textarea
        id={areaId}
        className={`w-full min-h-[92px] px-3.5 py-2.5 rounded-[12px] border bg-surface text-[16px] text-ink placeholder:text-ink-muted/70 transition-colors ${
          error ? 'border-absent' : 'border-line-strong focus:border-violet'
        } ${className}`}
        {...props}
      />
      {error && <p className="text-[14px] font-medium text-absent-ink">{error}</p>}
    </div>
  );
};

export const Card: React.FC<{ children: ReactNode; className?: string }> = ({ children, className = '' }) => (
  <div className={`bg-surface border border-line rounded-[16px] rc-shadow-card ${className}`}>
    {children}
  </div>
);

export type BentoVariant = 'default' | 'hero' | 'live' | 'dark' | 'glass';

export const BentoCard: React.FC<{
  children: ReactNode;
  variant?: BentoVariant;
  interactive?: boolean;
  className?: string;
}> = ({ children, variant = 'default', interactive = false, className = '' }) => {
  const variantStyles: Record<BentoVariant, string> = {
    default: 'bg-surface border border-line rounded-[16px] rc-shadow-card',
    hero: 'bg-surface border border-line-strong rounded-[20px] rc-shadow-card',
    live: 'bg-lime text-lime-ink border border-lime-border rounded-[20px] rc-shadow-card',
    dark: 'bg-bar-bg text-bar-ink border border-white/15 rounded-[20px] rc-shadow-float',
    glass: 'bg-surface border border-line-strong rounded-[20px] rc-shadow-float',
  };
  const hoverStyle = interactive
    ? 'transition-all duration-150 hover:-translate-y-0.5 hover:border-violet/45'
    : '';
  return <div className={`${variantStyles[variant]} ${hoverStyle} ${className}`}>{children}</div>;
};
