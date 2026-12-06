/** @type {import('next').NextConfig} */

// Security headers for the web app pages (the API adds its own headers in lib/router.ts).
const webHeaders = [
  { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://res.cloudinary.com; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests" },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];

const nextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // pg uses Node built-ins; keep it out of the bundle
  serverExternalPackages: ['pg'],
  // The React web app is built into /public by "npm run build". Any page address that is not an API route
  // and not a real file (e.g. /login, /owner/team) returns index.html so the React router can handle it.
  async rewrites() {
    return { fallback: [{ source: '/:path((?!api/).*)', destination: '/index.html' }] };
  },
  async headers() {
    return [
      { source: '/:path((?!api/).*)', headers: webHeaders },
      { source: '/assets/:file*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
    ];
  },
};
export default nextConfig;
