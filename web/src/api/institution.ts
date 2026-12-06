import { http } from '@/lib/http';
import type { Branding, Institution, InstitutionSettings } from '@/types';

export const institutionApi = {
  get: () => http.get<Institution>('/institution/profile').then((r) => r.data),
  updateProfile: (body: Partial<Institution>) => http.put<Institution>('/institution/profile', body).then((r) => r.data),
  updateBranding: (body: Branding) => http.put<Institution>('/institution/branding', body).then((r) => r.data),
  uploadImage: (kind: 'logo' | 'banner', file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return http.post<{ url: string }>(`/institution/branding/${kind}`, fd).then((r) => r.data);
  },
  updateSettings: (body: InstitutionSettings) => http.put<Institution>('/institution/settings', body).then((r) => r.data),
  completeSetupStep: (step: number) => http.post<Institution>('/institution/setup-step', { step }).then((r) => r.data),
};
