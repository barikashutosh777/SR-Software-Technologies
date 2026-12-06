import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Props { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl'; side?: boolean }

const widths = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' };

export function Modal({ open, onClose, title, children, footer, size = 'md', side }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    setTimeout(() => ref.current?.querySelector<HTMLElement>('input,select,textarea,button')?.focus(), 30);
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus(); };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    // Phones: a bottom sheet (up to 94% height) with its own scroll and the buttons always visible.
    // Larger screens: a centred dialog (or a side panel).
    <div className={cn('fixed inset-0 z-50 flex bg-slate-900/40 backdrop-blur-[1px]', side ? 'justify-end' : 'items-end justify-center sm:items-start sm:overflow-y-auto sm:p-4 sm:pt-16')} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
        className={cn('flex w-full flex-col bg-white shadow-xl', side ? 'h-full max-w-md' : cn('max-h-[94dvh] rounded-t-2xl sm:max-h-none sm:rounded-xl', widths[size]), 'th-sheet')}>
        {!side && <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden" aria-hidden />}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-3.5">
          <h2 className="min-w-0 text-base font-semibold text-slate-800">{title}</h2>
          <button onClick={onClose} className="-mr-1 shrink-0 rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 sm:p-1" aria-label="Close"><X className="h-5 w-5" /></button>
        </div>
        <div className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5', !side && 'sm:overflow-visible')}>{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:rounded-b-xl sm:px-5 sm:pb-3 [&>button]:flex-1 sm:[&>button]:flex-none">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
