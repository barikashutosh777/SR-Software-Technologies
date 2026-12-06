import { config } from './config';
import { ApiError } from './errors';
import { log, mask } from './log';

/**
 * Twilio Verify over its REST API (no SDK needed on Vercel). Twilio creates, sends and checks the code;
 * the API never sees or stores it.
 */
function auth() {
  const t = config().twilio;
  if (!t.accountSid || !t.verifyServiceSid || !((t.apiKeySid && t.apiKeySecret) || t.authToken))
    throw new Error('Twilio is not configured: set TWILIO_ACCOUNT_SID, TWILIO_VERIFY_SERVICE_SID and TWILIO_API_KEY_SID + TWILIO_API_KEY_SECRET (or TWILIO_AUTH_TOKEN)');
  const user = t.apiKeySid && t.apiKeySecret ? t.apiKeySid : t.accountSid;
  const pass = t.apiKeySid && t.apiKeySecret ? t.apiKeySecret : t.authToken;
  return 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64');
}

async function call(path: string, form: Record<string, string>) {
  const t = config().twilio;
  const res = await fetch(`${t.baseUrl}/v2/Services/${t.verifyServiceSid}/${path}`, {
    method: 'POST',
    headers: { Authorization: auth(), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as { status?: string; code?: number; message?: string };
  return { ok: res.ok, httpStatus: res.status, ...body };
}

export const twilio = {
  name: 'TWILIO_VERIFY',
  async start(phone: string, challengeId: string) {
    log.info(`Twilio: requesting SMS to ${mask.phone(phone)} (challenge ${mask.id(challengeId)})`);
    let r;
    try { r = await call('Verifications', { To: phone, Channel: 'sms' }); }
    catch (e) { log.error('Twilio: request failed', e); throw new ApiError(503, 'We could not send the SMS right now. Please try again.'); }
    if (r.ok) { log.info(`Twilio: SMS accepted, status ${r.status}`); return; }
    log.warn(`Twilio: start failed http=${r.httpStatus} code=${r.code} msg=${r.message}`);
    if (r.code === 60200 || r.code === 21211 || r.code === 21614) throw ApiError.bad('This mobile number cannot receive SMS. Please check it.', 'phone', 'Invalid mobile number');
    if (r.code === 60203) throw ApiError.tooMany('Too many codes sent to this number. Please try again later.');
    if (r.code === 21608) throw ApiError.bad('SMS cannot be sent to this number yet (Twilio trial accounts can only send to verified numbers).');
    if (r.httpStatus === 401) throw new ApiError(503, 'SMS service login failed. Please contact support.');
    throw new ApiError(503, 'We could not send the SMS right now. Please try again.');
  },
  async check(phone: string, code: string, challengeId: string): Promise<boolean> {
    try {
      const r = await call('VerificationCheck', { To: phone, Code: code });
      log.info(`Twilio: code check for challenge ${mask.id(challengeId)} -> ${r.ok ? r.status : 'error ' + r.code}`);
      return r.ok && r.status === 'approved';
    } catch (e) { log.error('Twilio: check failed', e); throw new ApiError(503, 'We could not check the code right now. Please try again.'); }
  },
};
