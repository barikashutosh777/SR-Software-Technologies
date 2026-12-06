// Creates the first super admin (run once from your laptop):
//   DATABASE_URL="postgresql://tuitionhub_app.<ref>:<password>@<pooler-host>:6543/postgres" \
//   ADMIN_NAME="Your Name" ADMIN_EMAIL="you@company.in" ADMIN_PHONE="+919876543210" ADMIN_PASSWORD="Strong2026Pass" \
//   npm run create-admin
// The password is stored as a BCrypt hash ($2b$, cost 12) - the Spring Boot API reads the same hash.
import pg from 'pg';
import bcrypt from 'bcryptjs';

// Reads DATABASE_URL from .env.local when it isn't set in the terminal (Node 20.12+).
try { if (!process.env.DATABASE_URL) process.loadEnvFile('.env.local'); } catch { /* no .env.local */ }

const { DATABASE_URL, ADMIN_NAME, ADMIN_EMAIL, ADMIN_PHONE, ADMIN_PASSWORD } = process.env;
if (!DATABASE_URL || !ADMIN_EMAIL || !ADMIN_PHONE || !ADMIN_PASSWORD) {
  console.error('Set DATABASE_URL, ADMIN_NAME, ADMIN_EMAIL, ADMIN_PHONE (+91...), ADMIN_PASSWORD');
  process.exit(1);
}
if (!/^\+[1-9]\d{7,14}$/.test(ADMIN_PHONE)) { console.error('ADMIN_PHONE must look like +919876543210'); process.exit(1); }
if (ADMIN_PASSWORD.length < 8 || !/[A-Za-z]/.test(ADMIN_PASSWORD) || !/\d/.test(ADMIN_PASSWORD)) { console.error('Password: 8+ characters with letters and numbers'); process.exit(1); }

const local = /localhost|127\.0\.0\.1/.test(DATABASE_URL);
const client = new pg.Client({ connectionString: DATABASE_URL, ssl: local ? undefined : { rejectUnauthorized: false } });
await client.connect();
try {
  await client.query('begin');
  await client.query("select set_config('app.platform', 'on', true)");
  const ex = await client.query("select 1 from tuitionhub.app_users where institution_id is null and lower(email) = lower($1)", [ADMIN_EMAIL]);
  if (ex.rowCount) { console.log('A company user with this email already exists - nothing changed.'); await client.query('rollback'); process.exit(0); }
  await client.query(`insert into tuitionhub.app_users (institution_id, name, email, phone, roles, status, password_hash)
    values (null, $1, lower($2), $3, '{SUPER_ADMIN}', 'ACTIVE', $4)`, [ADMIN_NAME || 'Super Admin', ADMIN_EMAIL, ADMIN_PHONE, await bcrypt.hash(ADMIN_PASSWORD, 12)]);
  await client.query('commit');
  console.log(`Super admin ${ADMIN_EMAIL} created. Sign in at your web app; the SMS code goes to ${ADMIN_PHONE.slice(0, 5)}*****${ADMIN_PHONE.slice(-3)}.`);
} catch (e) {
  await client.query('rollback').catch(() => {});
  console.error('Failed:', e.message);
  process.exit(1);
} finally { await client.end(); }
