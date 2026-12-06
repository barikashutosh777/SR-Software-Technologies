import { z } from 'zod';

/** Validates build-time environment variables once at start-up. Never put secrets in VITE_* vars:
 *  everything here is shipped to the browser. */
const schema = z.object({
  // Full URL (http://localhost:8080/api/v1) or a same-site path (/api/v1, used on Vercel where
  // /api/* is forwarded to the API project so the sign-in cookie stays first-party).
  VITE_API_BASE_URL: z
    .string()
    .refine((v) => v.startsWith('/') || /^https?:\/\/[^\s]+$/.test(v), 'Must be a full URL or a path starting with /')
    .default('/api/v1'), // web app and API on the same site (this project) - no .env needed
  VITE_USE_MOCK: z.enum(['true', 'false']).default('false'),
  VITE_IDLE_TIMEOUT_MINUTES: z.coerce.number().int().min(1).max(480).default(30),
  VITE_APP_NAME: z.string().min(1).default('TuitionHub'),
});

const parsed = schema.safeParse(import.meta.env);
if (!parsed.success) {
  // Fail fast with a readable error rather than an obscure runtime failure.
  console.error('Invalid environment configuration', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment configuration. Check your .env file.');
}

export const env = {
  apiBaseUrl: parsed.data.VITE_API_BASE_URL.replace(/\/$/, ''),
  useMock: parsed.data.VITE_USE_MOCK === 'true',
  idleTimeoutMs: parsed.data.VITE_IDLE_TIMEOUT_MINUTES * 60_000,
  appName: parsed.data.VITE_APP_NAME,
  isProd: import.meta.env.PROD,
};