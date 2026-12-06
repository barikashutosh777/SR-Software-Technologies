import { http } from '@/lib/http';
import type { AuthResponse, CaptchaAnswer, CaptchaImage, InviteInfo, LoginResult, OtpChallenge, PublicBranding, PublicSite, User } from '@/types';

const open = { skipAuthRefresh: true } as const;

export const authApi = {
  /** Number captcha (image + id). Asked for on sign-up, sending codes, password reset, and after a few wrong passwords. */
  captcha: () => http.get<CaptchaImage>('/auth/captcha', open).then((r) => r.data),
  /** slug may be empty: the server then finds the account by email + password (one login page for everyone).
   *  Admins and the company team get { otpRequired, otpToken } and must finish with loginVerify. */
  login: (slug: string, email: string, password: string, captcha?: CaptchaAnswer) =>
    http.post<LoginResult>('/auth/login', { institutionSlug: slug || undefined, email, password, ...captcha }, open).then((r) => r.data),
  loginVerify: (otpToken: string, otpCode: string) => http.post<AuthResponse>('/auth/login/verify', { otpToken, otpCode }, open).then((r) => r.data),
  me: () => http.get<User>('/auth/me').then((r) => r.data),
  logout: () => http.post('/auth/logout', null, open),
  /** Sign-up: send an SMS code to the owner's mobile. */
  sendOtp: (phone: string, captcha: CaptchaAnswer) => http.post<OtpChallenge>('/auth/otp/send', { purpose: 'REGISTER', phone, ...captcha }, open).then((r) => r.data),
  resendOtp: (otpToken: string) => http.post<OtpChallenge>('/auth/otp/resend', { otpToken }, open).then((r) => r.data),
  /** Always answers the same way, whether or not the email exists. */
  forgotPassword: (slug: string, email: string, captcha: CaptchaAnswer) =>
    http.post<OtpChallenge>('/auth/forgot-password', { institutionSlug: slug || undefined, email, ...captcha }, open).then((r) => r.data),
  resetPassword: (otpToken: string, otpCode: string, password: string) => http.post<{ message: string }>('/auth/reset-password', { otpToken, otpCode, password }, open).then((r) => r.data),
  invite: (token: string) => http.get<InviteInfo>(`/auth/invites/${encodeURIComponent(token)}`, open).then((r) => r.data),
  inviteOtp: (token: string, captcha: CaptchaAnswer) => http.post<OtpChallenge>(`/auth/invites/${encodeURIComponent(token)}/otp`, captcha, open).then((r) => r.data),
  acceptInvite: (token: string, password: string, otpToken: string, otpCode: string) =>
    http.post<AuthResponse>('/auth/accept-invite', { token, password, otpToken, otpCode }, open).then((r) => r.data),
  changePassword: (currentPassword: string, newPassword: string) => http.post('/auth/change-password', { currentPassword, newPassword }),
};

export interface RegisterInstitutionInput {
  institutionName: string; type: string; ownerName: string; email: string; phone: string; password: string; city: string; acceptTerms: boolean;
  planId?: string; offerCode?: string; otpToken: string; otpCode: string;
}
export interface RegisterResult extends AuthResponse { slug: string; trialDays: number; validUntil: string; message: string }

export const publicApi = {
  branding: (slug: string) => http.get<PublicBranding>(`/public/institutions/${encodeURIComponent(slug)}/branding`, open).then((r) => r.data),
  register: (input: RegisterInstitutionInput) => http.post<RegisterResult>('/public/institutions/register', input, open).then((r) => r.data),
  checkSlug: (slug: string) => http.get<{ available: boolean }>(`/public/institutions/slug-available`, { params: { slug }, ...open }).then((r) => r.data),
  statement: (token: string) => http.get(`/public/statements/${encodeURIComponent(token)}`, open).then((r) => r.data),
};

export const siteApi = {
  get: () => http.get<PublicSite>('/public/site', open).then((r) => r.data),
  checkOffer: (code: string, planId?: string) => http.get<{ code: string; title: string; discountPercent: number; extraFreeDays: number; validUntil?: string | null }>(`/public/offers/${encodeURIComponent(code)}`, { params: { planId }, ...open }).then((r) => r.data),
};
