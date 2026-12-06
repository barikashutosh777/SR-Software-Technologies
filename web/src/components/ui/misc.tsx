import type { ReactNode } from 'react';
import { Inbox, Loader2, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { LucideIcon } from 'lucide-react';

export function Spinner({ className, label = 'Loading...' }: { className?: string; label?: string }) {
  return <div role="status" className={cn('flex items-center justify-center gap-2 py-10 text-sm text-slate-500', className)}><Loader2 className="h-5 w-5 animate-spin text-brand" />{label}</div>;
}

export function Card({ children, className, title, actions }: { children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode }) {
  return (
    <section className={cn('card', className)}>
      {(title || actions) && (
        <div className="card-head flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <h3 className="card-title min-w-0 text-sm font-semibold text-slate-800">{title}</h3>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-lg font-bold text-slate-900 sm:text-xl">{title}</h1>
        {subtitle && <p className="mt-0.5 line-clamp-2 text-sm text-slate-500 sm:line-clamp-none">{subtitle}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const tones = {
  green: 'bg-green-50 text-green-700 ring-green-600/20', red: 'bg-red-50 text-red-700 ring-red-600/20', yellow: 'bg-yellow-50 text-yellow-800 ring-yellow-600/30',
  blue: 'bg-blue-50 text-blue-700 ring-blue-600/20', slate: 'bg-slate-100 text-slate-600 ring-slate-500/20', purple: 'bg-purple-50 text-purple-700 ring-purple-600/20',
};
export type Tone = keyof typeof tones;
export function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', tones[tone])}>{children}</span>;
}
export function statusTone(s: string): Tone {
  if (['ACTIVE', 'PAID', 'AVAILABLE'].includes(s)) return 'green';
  if (['VOID', 'CANCELLED', 'LEFT', 'SUSPENDED', 'DISABLED', 'OPEN'].includes(s)) return 'red';
  if (['PARTIAL', 'PENDING', 'INVITED', 'MAINTENANCE'].includes(s)) return 'yellow';
  if (['TRANSFERRED', 'PASSED_OUT'].includes(s)) return 'blue';
  return 'slate';
}

export function StatCard({ label, value, icon: Icon, tone = 'brand', sub }: { label: string; value: ReactNode; icon?: LucideIcon; tone?: 'brand' | 'green' | 'red' | 'yellow'; sub?: ReactNode }) {
  const t = { brand: 'bg-brand-light text-brand', green: 'bg-green-100 text-green-700', red: 'bg-red-100 text-red-700', yellow: 'bg-yellow-100 text-yellow-700' }[tone];
  return (
    <div className="card flex items-center gap-3 p-4">
      {Icon && <div className={cn('rounded-lg p-2.5', t)}><Icon className="h-5 w-5" /></div>}
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-slate-500">{label}</p>
        <p className="truncate text-lg font-bold text-slate-900">{value}</p>
        {sub && <p className="truncate text-xs text-slate-500">{sub}</p>}
      </div>
    </div>
  );
}

export function EmptyState({ title, message, action, icon: Icon = Inbox }: { title: string; message?: string; action?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
      <Icon className="h-10 w-10 text-slate-300" />
      <p className="mt-3 font-medium text-slate-700">{title}</p>
      {message && <p className="mt-1 max-w-sm text-sm text-slate-500">{message}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="m-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
      {message} {onRetry && <button className="ml-2 font-semibold underline" onClick={onRetry}>Retry</button>}
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { value: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="no-scrollbar no-print -mx-4 mb-4 flex gap-1 overflow-x-auto border-b border-slate-200 px-4 sm:mx-0 sm:px-0">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={value === t.value} onClick={(e) => { onChange(t.value); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); }}
          className={cn('-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition sm:py-2',
            value === t.value ? 'border-brand text-brand' : 'border-transparent text-slate-500 hover:text-slate-700')}>
          {t.label}{t.count !== undefined && <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Pagination({ page, totalPages, total, onChange }: { page: number; totalPages: number; total: number; onChange: (p: number) => void }) {
  if (totalPages <= 1) return <p className="px-4 py-3 text-xs text-slate-500">{total} record{total === 1 ? '' : 's'}</p>;
  return (
    <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm">
      <span className="text-xs text-slate-500">{total} records, page {page + 1} of {totalPages}</span>
      <div className="flex gap-1">
        <button className="rounded-md border border-slate-300 p-1.5 disabled:opacity-40" disabled={page === 0} onClick={() => onChange(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
        <button className="rounded-md border border-slate-300 p-1.5 disabled:opacity-40" disabled={page + 1 >= totalPages} onClick={() => onChange(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
      </div>
    </div>
  );
}
