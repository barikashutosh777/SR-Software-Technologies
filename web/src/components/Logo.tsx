import { GraduationCap } from 'lucide-react';
import { safeImageUrl } from '@/lib/security';
import { initials } from '@/lib/format';
import { cn } from '@/lib/utils';

export function InstitutionLogo({ url, name, className }: { url?: string | null; name: string; className?: string }) {
  const src = safeImageUrl(url);
  if (src) return <img src={src} alt={`${name} logo`} className={cn('h-10 w-10 rounded-lg bg-white object-contain', className)} />;
  return (
    <div className={cn('flex h-10 w-10 items-center justify-center rounded-lg bg-brand text-sm font-bold text-white', className)} aria-label={`${name} logo`}>
      {name ? initials(name) : <GraduationCap className="h-5 w-5" />}
    </div>
  );
}

export function Avatar({ url, name, size = 'md' }: { url?: string | null; name: string; size?: 'sm' | 'md' | 'lg' }) {
  const src = safeImageUrl(url);
  const s = { sm: 'h-8 w-8 text-xs', md: 'h-10 w-10 text-sm', lg: 'h-16 w-16 text-lg' }[size];
  return src
    ? <img src={src} alt={name} className={cn('rounded-full object-cover', s)} />
    : <div className={cn('flex shrink-0 items-center justify-center rounded-full bg-brand-light font-semibold text-brand', s)}>{initials(name)}</div>;
}
