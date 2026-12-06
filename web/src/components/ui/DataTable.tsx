import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useIsPhone } from '@/lib/useMediaQuery';
import { EmptyState, Spinner } from './misc';

/**
 * mobile: how the column shows on phones, where each row becomes a card.
 *  - 'title'  : the card heading (default: the first column)
 *  - 'row'    : label on the left, value on the right (default)
 *  - 'full'   : label above, value full width (buttons, inputs, long text)
 *  - 'actions': bottom of the card, right-aligned (default for columns with an empty header)
 *  - 'hide'   : not shown on phones
 */
export interface Column<T> { header: string; cell: (row: T) => ReactNode; className?: string; align?: 'right' | 'center'; mobile?: 'title' | 'row' | 'full' | 'actions' | 'hide' }

interface Props<T> { columns: Column<T>[]; rows: T[] | undefined; loading?: boolean; rowKey: (r: T) => string; onRowClick?: (r: T) => void; empty?: ReactNode; footer?: ReactNode; rowClass?: (r: T) => string; cardsOnPhone?: boolean }

export function DataTable<T>({ columns, rows, loading, rowKey, onRowClick, empty, footer, rowClass, cardsOnPhone = true }: Props<T>) {
  const phone = useIsPhone();
  if (loading) return <Spinner />;
  if (!rows?.length) return <>{empty ?? <EmptyState title="Nothing here yet" />}</>;

  if (phone && cardsOnPhone) {
    const kind = (c: Column<T>, i: number) => c.mobile ?? (i === 0 ? 'title' : !c.header.trim() ? 'actions' : 'row');
    return (
      <div className="divide-y divide-slate-100" role="list">
        {rows.map((r) => {
          const cols = columns.map((c, i) => ({ c, k: kind(c, i), i }));
          const title = cols.filter((x) => x.k === 'title'); const actions = cols.filter((x) => x.k === 'actions');
          return (
            <div key={rowKey(r)} role="listitem" onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={cn('px-4 py-3', onRowClick && 'cursor-pointer active:bg-slate-50', rowClass?.(r))}>
              {title.length > 0 && <div className="mb-1.5 text-[15px] font-medium text-slate-900">{title.map((x) => <div key={x.i}>{x.c.cell(r)}</div>)}</div>}
              <dl className="space-y-1 text-sm">
                {cols.filter((x) => x.k === 'row' || x.k === 'full').map(({ c, k, i }) => {
                  const v = c.cell(r);
                  if (v === null || v === undefined || v === false || v === '') return null;
                  return k === 'full'
                    ? <div key={i}><dt className="mb-0.5 text-xs text-slate-500">{c.header}</dt><dd>{v}</dd></div>
                    : <div key={i} className="flex items-start justify-between gap-3"><dt className="shrink-0 pt-0.5 text-xs text-slate-500">{c.header}</dt><dd className="min-w-0 text-right">{v}</dd></div>;
                })}
              </dl>
              {actions.length > 0 && <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5" onClick={(e) => onRowClick && e.stopPropagation()}>{actions.map((x) => <div key={x.i}>{x.c.cell(r)}</div>)}</div>}
            </div>
          );
        })}
        {footer && <div className="overflow-x-auto bg-slate-50 text-sm font-semibold"><table className="min-w-full"><tfoot>{footer}</tfoot></table></div>}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-slate-100">
        <thead className="bg-slate-50">
          <tr>{columns.map((c, ci) => <th key={`${ci}-${c.header}`} className={cn('th', c.align === 'right' && 'text-right', c.align === 'center' && 'text-center', c.className)}>{c.header}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {rows.map((r) => (
            <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={cn(onRowClick && 'cursor-pointer hover:bg-slate-50', rowClass?.(r))}>
              {columns.map((c, ci) => <td key={`${ci}-${c.header}`} className={cn('td', c.align === 'right' && 'text-right tabular-nums', c.align === 'center' && 'text-center', c.className)}>{c.cell(r)}</td>)}
            </tr>
          ))}
        </tbody>
        {footer && <tfoot className="bg-slate-50 font-semibold">{footer}</tfoot>}
      </table>
    </div>
  );
}
