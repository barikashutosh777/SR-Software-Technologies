import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { authApi } from '@/api/auth';
import type { CaptchaAnswer } from '@/types';
import { cn } from '@/lib/utils';

/**
 * Number captcha: the server draws a random number as a picture and only accepts it once.
 * Change `resetKey` after a failed attempt to load a fresh picture (each picture works only once).
 */
export function CaptchaField({ onChange, resetKey = 0, error, className }: {
  onChange: (v: CaptchaAnswer | null) => void; resetKey?: number; error?: string; className?: string;
}) {
  const [img, setImg] = useState<{ id: string; src: string } | null>(null);
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadErr, setLoadErr] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setLoadErr(false); setCode(''); onChange(null);
    try { const c = await authApi.captcha(); setImg({ id: c.captchaId, src: c.image }); }
    catch { setLoadErr(true); }
    finally { setLoading(false); }
  }, [onChange]);

  useEffect(() => { void load(); }, [resetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pictures expire after a few minutes: quietly load a new one.
  useEffect(() => { const t = window.setTimeout(() => void load(), 170_000); return () => window.clearTimeout(t); }, [img?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={cn('rounded-xl border border-slate-200 bg-slate-50 p-3', className)}>
      <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-600"><ShieldCheck className="h-4 w-4 text-emerald-600" />Type the number you see in the picture</p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex h-[58px] w-[190px] items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white">
          {img && !loading ? <img src={img.src} alt="Security check: a number with background lines" className="h-full w-full object-contain" draggable={false} />
            : <span className="text-xs text-slate-400">{loadErr ? 'Could not load' : 'Loading…'}</span>}
        </div>
        <button type="button" onClick={() => void load()} className="rounded-lg p-2 text-slate-500 hover:bg-white hover:text-slate-700" aria-label="Show a different number" title="Show a different number">
          <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
        </button>
        <input
          className={cn('input w-32 text-center text-lg font-semibold tracking-[0.3em]', error && 'border-red-400')}
          inputMode="numeric" autoComplete="off" maxLength={8} placeholder="------" aria-label="Number in the picture"
          value={code}
          onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); setCode(v); onChange(img && v.length >= 4 ? { captchaId: img.id, captchaCode: v } : null); }}
        />
      </div>
      {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}
    </div>
  );
}
