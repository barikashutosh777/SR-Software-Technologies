import { Star } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Read-only star rating (supports halves visually by rounding). */
export function Stars({ value, size = 'sm', showValue }: { value: number | null | undefined; size?: 'xs' | 'sm' | 'md'; showValue?: boolean }) {
  const v = value ?? 0; const px = size === 'xs' ? 'h-3 w-3' : size === 'md' ? 'h-5 w-5' : 'h-4 w-4';
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={value === null || value === undefined ? 'Not rated' : `${v} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} className={cn(px, i <= Math.round(v) ? 'fill-amber-400 text-amber-400' : 'text-slate-300')} />)}
      {showValue && <span className="ml-1 text-xs font-semibold text-slate-600">{value === null || value === undefined ? '-' : `${v}/5`}</span>}
    </span>
  );
}

/** Clickable 1-5 stars. */
export function StarInput({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  const words = ['', 'Poor', 'Needs work', 'Good', 'Very good', 'Excellent'];
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-slate-700">{label}</span>
      <span className="flex items-center gap-2">
        <span role="radiogroup" aria-label={label} className="inline-flex">
          {[1, 2, 3, 4, 5].map((i) => (
            <button key={i} type="button" role="radio" aria-checked={value === i} aria-label={`${i} star${i > 1 ? 's' : ''}`} onClick={() => onChange(i)} className="p-0.5">
              <Star className={cn('h-6 w-6 transition', i <= value ? 'fill-amber-400 text-amber-400' : 'text-slate-300 hover:text-amber-300')} />
            </button>
          ))}
        </span>
        <span className="w-20 text-xs text-slate-500">{words[value] ?? ''}</span>
      </span>
    </div>
  );
}
