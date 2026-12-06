import { useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { IMAGE_TYPES, safeImageUrl, validateFile } from '@/lib/security';
import { Button } from './Button';

interface Props { label: string; value?: string | null; onUpload: (file: File) => Promise<string>; onClear: () => void; maxMb: number; hint?: string; aspect?: 'square' | 'wide' }

export function ImageUpload({ label, value, onUpload, onClear, maxMb, hint, aspect = 'square' }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const src = safeImageUrl(value);
  async function pick(f?: File) {
    if (!f) return;
    const e = validateFile(f, { types: IMAGE_TYPES, maxMb });
    setErr(e);
    if (e) return;
    setBusy(true);
    try { await onUpload(f); } catch { setErr('Upload failed'); } finally { setBusy(false); if (ref.current) ref.current.value = ''; }
  }
  return (
    <div>
      <p className="label">{label}</p>
      <div className="flex items-center gap-3">
        <div className={aspect === 'wide' ? 'h-20 w-48 overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50' : 'h-20 w-20 overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50'}>
          {src ? <img src={src} alt={label} className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-xs text-slate-400">None</div>}
        </div>
        <div className="flex flex-col gap-1.5">
          <input ref={ref} type="file" accept={IMAGE_TYPES.join(',')} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          <Button size="sm" variant="secondary" loading={busy} onClick={() => ref.current?.click()}><Upload className="h-3.5 w-3.5" />Upload</Button>
          {src && <Button size="sm" variant="ghost" onClick={onClear}><X className="h-3.5 w-3.5" />Remove</Button>}
        </div>
      </div>
      {err ? <p className="mt-1 text-xs text-red-600">{err}</p> : <p className="mt-1 text-xs text-slate-500">{hint ?? `PNG, JPG or WEBP up to ${maxMb} MB`}</p>}
    </div>
  );
}
