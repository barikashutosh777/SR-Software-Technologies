/**
 * All settings come from environment variables (Vercel: Project -> Settings -> Environment Variables).
 * Same names as the Spring Boot API, so one .env works for both.
 */
function req(name: string): string {
  const v = process.env[name];
  if (!v || !v.trim()) throw new Error(`Missing environment variable ${name}`);
  return v.trim();
}
const opt = (name: string, d = '') => (process.env[name] ?? d).trim();
const num = (name: string, d: number) => { const v = Number(process.env[name]); return Number.isFinite(v) && v > 0 ? v : d; };

let cached: ReturnType<typeof load> | null = null;

function load() {
  const prod = opt('APP_ENV', process.env.VERCEL_ENV === 'production' ? 'prod' : 'dev') === 'prod';
  const cfg = {
    prod,
    appUrl: opt('APP_URL', 'http://localhost:5173').replace(/\/+$/, ''),
    corsOrigins: opt('CORS_ALLOWED_ORIGINS', 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
    dbUrl: req('DATABASE_URL'),
    db: { max: num('DB_POOL_SIZE', 3) },
    jwt: { secret: req('JWT_SECRET'), issuer: opt('JWT_ISSUER', 'tuitionhub'), accessTtlSec: num('JWT_ACCESS_TTL_SECONDS', 900), refreshTtlSec: num('JWT_REFRESH_TTL_SECONDS', 14 * 86400) },
    cookie: { name: 'th_rt', secure: opt('COOKIE_SECURE', 'true') !== 'false', sameSite: (opt('COOKIE_SAMESITE', 'Strict') as 'Strict' | 'Lax' | 'None'), path: '/api/v1/auth', domain: opt('COOKIE_DOMAIN') },
    twilio: {
      accountSid: opt('TWILIO_ACCOUNT_SID'), apiKeySid: opt('TWILIO_API_KEY_SID'), apiKeySecret: opt('TWILIO_API_KEY_SECRET'),
      authToken: opt('TWILIO_AUTH_TOKEN'), verifyServiceSid: opt('TWILIO_VERIFY_SERVICE_SID'),
      baseUrl: opt('TWILIO_VERIFY_BASE_URL', 'https://verify.twilio.com'),
    },
    otp: { ttlSec: 600, maxAttempts: 5, maxPerPhonePer10Min: 3, maxPerPhonePerDay: 10, maxPerIpPerHour: 20, resendAfterSec: 30, defaultCountryCode: '91' },
    captcha: { ttlSec: 180, length: 6 },
    crypto: { masterKey: opt('DATA_MASTER_KEY'), previousMasterKey: opt('DATA_MASTER_KEY_PREVIOUS') },
    security: { maxFailedLogins: 5, lockMinutes: 15, loginCaptchaAfter: 3, bcryptCost: 12 },
    cronSecret: opt('CRON_SECRET'),
  };
  if (cfg.jwt.secret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters (use 64 random characters)');
  if (!cfg.crypto.masterKey) throw new Error('DATA_MASTER_KEY is required (openssl rand -base64 32)');
  if (prod) {
    if (cfg.crypto.masterKey === 'ZGV2LW9ubHktbWFzdGVyLWtleS0tZG8tbm90LXVzZSE=') throw new Error('The development DATA_MASTER_KEY must not be used in production');
    if (!cfg.cookie.secure) throw new Error('COOKIE_SECURE must be true in production');
  }
  return cfg;
}

export function config() {
  if (!cached) cached = load();
  return cached;
}
export type Config = ReturnType<typeof load>;
