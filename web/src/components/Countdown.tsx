import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

/** Remaining time until the END of the given date (YYYY-MM-DD, local) or an ISO timestamp. */
export function useCountdown(until?: string | null) {
  const end = until ? (until.length === 10 ? new Date(`${until}T23:59:59`) : new Date(until)).getTime() : 0;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!end) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [end]);
  const ms = Math.max(0, end - now);
  return { ms, done: !!end && ms === 0, days: Math.floor(ms / 86_400_000), hours: Math.floor((ms / 3_600_000) % 24), minutes: Math.floor((ms / 60_000) % 60), seconds: Math.floor((ms / 1000) % 60) };
}

/** Live D:H:M:S boxes. */
export function Countdown({ until, className, tone = 'dark', compact }: { until?: string | null; className?: string; tone?: 'dark' | 'light'; compact?: boolean }) {
  const c = useCountdown(until);
  if (!until) return null;
  const parts: [number, string][] = [[c.days, 'days'], [c.hours, 'hrs'], [c.minutes, 'min'], [c.seconds, 'sec']];
  if (compact) return <span className={cn('font-mono tabular-nums', className)} role="timer" aria-live="off">{c.days}d {String(c.hours).padStart(2, '0')}h {String(c.minutes).padStart(2, '0')}m {String(c.seconds).padStart(2, '0')}s</span>;
  return (
    <div className={cn('flex gap-1.5', className)} role="timer" aria-label={`${c.days} days ${c.hours} hours ${c.minutes} minutes left`}>
      {parts.map(([v, l]) => (
        <div key={l} className={cn('min-w-[3rem] rounded-lg px-2 py-1 text-center', tone === 'dark' ? 'bg-slate-900 text-white' : 'bg-white/15 text-white ring-1 ring-white/25')}>
          <p className="font-mono text-lg font-bold tabular-nums leading-tight">{String(v).padStart(2, '0')}</p>
          <p className="text-[10px] uppercase tracking-wide opacity-70">{l}</p>
        </div>
      ))}
    </div>
  );
}
