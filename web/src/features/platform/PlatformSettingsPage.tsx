import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { platformApi } from '@/api/platform';
import { http } from '@/lib/http';
import { Button, Card, ImageUpload, Input, PageHeader, Select, Spinner, Textarea, useToast } from '@/components/ui';
import { apiErrorMessage } from '@/lib/http';
import type { PlatformSettings } from '@/types';

export function PlatformSettingsPage() {
  const qc = useQueryClient(); const toast = useToast();
  const { data } = useQuery({ queryKey: ['platformSettings'], queryFn: platformApi.settings });
  const { data: plans } = useQuery({ queryKey: ['plans'], queryFn: platformApi.plans });
  const [f, setF] = useState<PlatformSettings | null>(null);
  useEffect(() => { if (data) setF(data); }, [data]);
  const save = useMutation({ mutationFn: () => platformApi.saveSettings(f!), onSuccess: () => { qc.invalidateQueries({ queryKey: ['platformSettings'] }); toast.success('Saved. Institutions see the new details on their next page load.'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  if (!f) return <Spinner />;
  return (
    <div>
      <PageHeader title="Company settings" subtitle="Your company details appear in every institution's app footer, renewal messages and legal pages." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Company" className="p-0">
          <div className="space-y-3 p-4">
            <ImageUpload label="Company logo" value={f.logoUrl} maxMb={1} onUpload={async (file) => { const fd = new FormData(); fd.append('file', file); const r = await http.post<{ url: string }>('/platform/logo', fd); setF({ ...f, logoUrl: r.data.url }); return r.data.url; }} onClear={() => setF({ ...f, logoUrl: null })} />
            <Input label="Company name" value={f.companyName} maxLength={100} onChange={(e) => setF({ ...f, companyName: e.target.value })} />
            <Textarea label="Address" value={f.address} maxLength={250} onChange={(e) => setF({ ...f, address: e.target.value })} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Support email" type="email" value={f.supportEmail} onChange={(e) => setF({ ...f, supportEmail: e.target.value })} />
              <Input label="Support phone / WhatsApp" value={f.supportPhone} onChange={(e) => setF({ ...f, supportPhone: e.target.value })} />
            </div>
            <Input label="Website" value={f.website ?? ''} placeholder="https://" onChange={(e) => setF({ ...f, website: e.target.value })} />
          </div>
        </Card>
        <div className="space-y-5">
          <Card title="New sign-ups" className="p-0">
            <div className="space-y-3 p-4">
              <Select label="Plan for self-registered institutions" value={f.defaultPlanId ?? ''} onChange={(e) => setF({ ...f, defaultPlanId: e.target.value })} options={(plans ?? []).filter((p) => p.isActive).map((p) => ({ value: p.id, label: p.name }))} />
              <Input label="Free days for new institutions" type="number" min={0} max={365} value={f.defaultTrialDays} onChange={(e) => setF({ ...f, defaultTrialDays: Number(e.target.value) })} hint="30 = 1 month free (default). Change any time for a new offer. For one institution only, use Extend free trial on its page." />
              <div className="flex gap-2">{[30, 60, 90].map((d) => <Button key={d} size="sm" variant="secondary" onClick={() => setF({ ...f, defaultTrialDays: d })}>{d / 30} month{d > 30 ? 's' : ''}</Button>)}</div>
              <Input label="GST on subscription (%)" type="number" min={0} max={28} value={f.gstPercent ?? 0} onChange={(e) => setF({ ...f, gstPercent: Number(e.target.value) })} hint="Keep 0 until your company has a GSTIN. After GST registration, set 18 (software services)." />
            </div>
          </Card>
          <Card title="Announcement to all institutions" className="p-0">
            <div className="space-y-3 p-4">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.announcement.active} onChange={(e) => setF({ ...f, announcement: { ...f.announcement, active: e.target.checked } })} />Show banner in every institution's app</label>
              <Textarea label="Message" maxLength={250} value={f.announcement.text} onChange={(e) => setF({ ...f, announcement: { ...f.announcement, text: e.target.value } })} placeholder="e.g. Scheduled maintenance on Sunday 2-3 AM" />
              <Select label="Style" value={f.announcement.level} onChange={(e) => setF({ ...f, announcement: { ...f.announcement, level: e.target.value as 'info' } })} options={[{ value: 'info', label: 'Information (blue)' }, { value: 'warning', label: 'Warning (amber)' }]} />
            </div>
          </Card>
        </div>
      </div>
      <div className="mt-5 flex justify-end"><Button loading={save.isPending} onClick={() => save.mutate()}>Save settings</Button></div>
    </div>
  );
}
