import { useQuery } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { hostelApi } from '@/api/hostel';
import { useAuth } from '@/auth/AuthProvider';
import { ContactButtons } from '@/components/ContactButtons';
import { Badge, Card } from '@/components/ui';
import { displayPhone } from '@/lib/contact';
import { initials } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { HostelWarden, WardenContact } from '@/types';

export const WARDEN_ROLE_LABEL: Record<HostelWarden['role'], string> = { WARDEN: 'Warden', ASSISTANT: 'Assistant warden', NIGHT: 'Night warden', SECURITY: 'Security' };

/** One warden with call and WhatsApp buttons. */
export function WardenCard({ w, hostelName }: { w: HostelWarden; hostelName?: string }) {
  const { user } = useAuth();
  const msg = `Hello ${w.name.split(' ')[0]}, this is ${user?.name ?? ''}${user?.institution ? ` from ${user.institution.name}` : ''}${hostelName ? `. Regarding ${hostelName}: ` : '.'}`;
  return (
    <div className="flex min-w-[240px] flex-1 items-start gap-3 rounded-xl border border-slate-200 bg-white p-3">
      <div className="relative">
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-light text-sm font-bold text-brand">{initials(w.name)}</div>
        {w.gender && w.gender !== 'OTHER' && <span className={cn('absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white', w.gender === 'FEMALE' ? 'bg-pink-500' : 'bg-green-500')} />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5"><p className="truncate font-semibold text-slate-900">{w.name}</p>{w.isPrimary && <Badge tone="blue">In charge</Badge>}</div>
        <p className="text-xs text-slate-500">{WARDEN_ROLE_LABEL[w.role]}{w.duty ? ` · ${w.duty}` : ''}</p>
        {hostelName && <p className="text-xs text-slate-500">{hostelName}</p>}
        <p className="mt-0.5 text-sm font-medium text-slate-700">{displayPhone(w.phone)}</p>
        <ContactButtons className="mt-2" phone={w.phone} name={w.name} message={msg} />
      </div>
    </div>
  );
}

/**
 * Warden contacts for every hostel (or one hostel).
 * Visible to every logged-in user of the institution: admin, teachers, accountants and employees.
 */
export function WardenContacts({ hostelId, title = 'Hostel wardens', bare }: { hostelId?: string; title?: string; bare?: boolean }) {
  const { hasModule } = useAuth();
  const { data } = useQuery({ queryKey: ['wardens'], queryFn: hostelApi.wardens, enabled: hasModule('HOSTEL'), staleTime: 60_000 });
  if (!hasModule('HOSTEL') || !data) return null;
  const list = hostelId ? data.filter((w) => w.hostelId === hostelId) : data;
  const groups = list.reduce<Record<string, WardenContact[]>>((g, w) => { (g[w.hostelId] ??= []).push(w); return g; }, {});
  const body = !list.length ? <p className="p-4 text-sm text-slate-500">No warden added yet. The admin can add wardens in Hostels, Rooms & Beds.</p> : (
    <div className="space-y-4 p-4">
      {Object.values(groups).map((ws) => (
        <div key={ws[0]!.hostelId}>
          {!hostelId && <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{ws[0]!.hostelName} · {ws[0]!.hostelType.toLowerCase()}</p>}
          <div className="flex flex-wrap gap-3">{ws.map((w) => <WardenCard key={w.id} w={w} hostelName={ws[0]!.hostelName} />)}</div>
        </div>
      ))}
    </div>
  );
  if (bare) return body;
  return <Card title={<span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-brand" />{title}</span>}>{body}</Card>;
}
