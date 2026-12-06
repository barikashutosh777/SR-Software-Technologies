import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { studentsApi } from '@/api/students';
import { Avatar } from '@/components/Logo';
import { money } from '@/lib/format';
import type { Student } from '@/types';

/** Accessible search-as-you-type student selector. */
export function StudentPicker({ value, onChange, label = 'Student', excludeWithHostel }: { value: Student | null; onChange: (s: Student | null) => void; label?: string; excludeWithHostel?: boolean }) {
  const [q, setQ] = useState('');
  const [deb, setDeb] = useState('');
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const t = setTimeout(() => setDeb(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  useEffect(() => { const h = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  const { data, isFetching } = useQuery({ queryKey: ['studentSearch', deb], queryFn: () => studentsApi.list({ q: deb, status: 'ACTIVE', size: 8 }), enabled: deb.length >= 2 });
  const rows = (data?.content ?? []).filter((s) => !excludeWithHostel || !s.hostelBed);

  if (value) return (
    <div>
      <p className="label">{label}</p>
      <div className="flex items-center gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2">
        <Avatar name={`${value.firstName} ${value.lastName}`} url={value.photoUrl} size="sm" />
        <div className="flex-1"><p className="text-sm font-medium">{value.firstName} {value.lastName}</p><p className="text-xs text-slate-500">{value.admissionNo} · {value.className}</p></div>
        <button type="button" onClick={() => onChange(null)} className="text-slate-400 hover:text-slate-600" aria-label="Clear student"><X className="h-4 w-4" /></button>
      </div>
    </div>
  );
  return (
    <div ref={box} className="relative">
      <label className="label" htmlFor="student-search">{label}</label>
      <div className="relative">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input id="student-search" role="combobox" aria-expanded={open} aria-autocomplete="list" className="input pl-9" placeholder="Type name, admission no. or phone" value={q} maxLength={60}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} autoComplete="off" />
      </div>
      {open && deb.length >= 2 && (
        <ul role="listbox" className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {isFetching && !rows.length && <li className="px-3 py-2 text-sm text-slate-400">Searching...</li>}
          {!isFetching && !rows.length && <li className="px-3 py-2 text-sm text-slate-400">No students found</li>}
          {rows.map((s) => (
            <li key={s.id} role="option" aria-selected={false}>
              <button type="button" className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-slate-50" onClick={() => { onChange(s); setOpen(false); setQ(''); }}>
                <Avatar name={`${s.firstName} ${s.lastName}`} url={s.photoUrl} size="sm" />
                <div className="flex-1"><p className="text-sm font-medium">{s.firstName} {s.lastName}</p><p className="text-xs text-slate-500">{s.admissionNo} · {s.className}</p></div>
                {(s.totalDue ?? 0) > 0 && <span className="text-xs font-semibold text-red-600">{money(s.totalDue)} due</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
