import { Check } from 'lucide-react';
import { MODULES, MODULE_INFO, withDependencies } from '@/lib/modules';
import { cn } from '@/lib/utils';
import type { Module } from '@/types';
import { Badge } from '@/components/ui';

/** On/off switches for every sellable module. Required modules are added automatically. */
export function ModulePicker({ value, onChange, disabled }: { value: Module[]; onChange: (m: Module[]) => void; disabled?: boolean }) {
  const toggle = (m: Module) => {
    if (value.includes(m)) {
      // Removing a module also removes modules that depend on it.
      const next = value.filter((x) => x !== m && !MODULE_INFO[x].requires.includes(m));
      onChange(next);
    } else onChange(withDependencies([...value, m]));
  };
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {MODULES.map((m) => {
        const on = value.includes(m);
        return (
          <button type="button" key={m} disabled={disabled} onClick={() => toggle(m)} aria-pressed={on}
            className={cn('flex items-start gap-3 rounded-lg border p-3 text-left transition disabled:opacity-60', on ? 'border-brand bg-brand-light' : 'border-slate-200 bg-white hover:bg-slate-50')}>
            <span className={cn('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border', on ? 'border-brand bg-brand text-white' : 'border-slate-300')}>{on && <Check className="h-3.5 w-3.5" />}</span>
            <span>
              <span className="block text-sm font-semibold text-slate-800">{MODULE_INFO[m].label}</span>
              <span className="block text-xs text-slate-500">{MODULE_INFO[m].description}</span>
              {MODULE_INFO[m].requires.length > 0 && <span className="mt-1 block text-[11px] text-slate-400">Needs: {MODULE_INFO[m].requires.map((r) => MODULE_INFO[r].label).join(', ')}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function ModuleBadges({ modules }: { modules: Module[] }) {
  return <div className="flex flex-wrap gap-1">{modules.map((m) => <Badge key={m} tone="blue">{MODULE_INFO[m].label.split(' ')[0]}</Badge>)}</div>;
}
