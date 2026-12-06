import { Badge, type Tone } from '@/components/ui';
import { daysBetween, fmtDate, toISODate } from '@/lib/format';
import type { SubscriptionStatus } from '@/types';

export const subTone: Record<SubscriptionStatus, Tone> = { ACTIVE: 'green', TRIAL: 'blue', EXPIRED: 'red', SUSPENDED: 'slate' };
export const subLabel: Record<SubscriptionStatus, string> = { ACTIVE: 'Active (paid)', TRIAL: 'Free / trial', EXPIRED: 'Expired', SUSPENDED: 'Deactivated' };
export function SubStatusBadge({ status }: { status: SubscriptionStatus }) { return <Badge tone={subTone[status]}>{subLabel[status]}</Badge>; }
export function ValidUntil({ date }: { date: string }) {
  const left = daysBetween(toISODate(), date);
  return <div><p>{fmtDate(date)}</p><p className={`text-xs ${left < 0 ? 'text-red-600' : left <= 15 ? 'text-amber-600' : 'text-slate-500'}`}>{left < 0 ? `${-left} days ago` : `${left} days left`}</p></div>;
}
