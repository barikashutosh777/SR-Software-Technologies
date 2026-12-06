import { useState } from 'react';
import { useAuth } from '@/auth/AuthProvider';
import { Forbidden } from '@/auth/guards';
import { Button, Card, PageHeader, Tabs } from '@/components/ui';
import { P } from '@/lib/permissions';
import { env } from '@/config/env';
import { ProfileForm } from './ProfileForm';
import { BrandingForm } from './BrandingForm';
import { PreferencesForm } from './PreferencesForm';
import { UsersPanel } from './UsersPanel';
import { PlanPanel } from './PlanPanel';

type Tab = 'profile' | 'branding' | 'preferences' | 'users' | 'plan' | 'demo';

export function SettingsPage() {
  const { can, user } = useAuth();
  const tabs: { value: Tab; label: string }[] = [];
  if (can(P.INSTITUTION_MANAGE)) tabs.push({ value: 'profile', label: 'Institution profile' });
  if (can(P.BRANDING_MANAGE)) tabs.push({ value: 'branding', label: 'Branding' });
  if (can(P.INSTITUTION_MANAGE)) tabs.push({ value: 'preferences', label: 'Preferences' });
  if (can(P.USER_MANAGE)) tabs.push({ value: 'users', label: 'Users & roles' });
  if (can(P.INSTITUTION_MANAGE)) tabs.push({ value: 'plan', label: 'My plan & data' });
  if (env.useMock && can(P.INSTITUTION_MANAGE)) tabs.push({ value: 'demo', label: 'Demo data' });
  const [tab, setTab] = useState<Tab>(tabs[0]?.value ?? 'profile');
  if (!tabs.length || !user?.institution) return <Forbidden />;
  return (
    <div>
      <PageHeader title="Settings" subtitle={`Your login page: ${window.location.origin}/i/${user.institution.slug}/login`} />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      <Card className="p-5">
        {tab === 'profile' && <ProfileForm />}
        {tab === 'branding' && <BrandingForm />}
        {tab === 'preferences' && <PreferencesForm />}
        {tab === 'plan' && <PlanPanel />}
        {tab === 'users' && <UsersPanel />}
        {tab === 'demo' && (
          <div className="max-w-lg space-y-3 text-sm text-slate-600">
            <p>The app is running in <b>demo mode</b>. All data lives in this browser only.</p>
            <Button variant="danger" onClick={async () => { const m = await import('@/mock/server'); m.resetMockData(); window.location.href = '/'; }}>Reset demo data</Button>
          </div>
        )}
      </Card>
    </div>
  );
}
