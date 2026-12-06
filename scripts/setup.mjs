// First-run setup and start-up checks, called by scripts/dev.mjs before the app starts.
//  - No .env.local yet: asks for the database password and Twilio values, generates the secret keys
//    on this computer, tests the database connection and writes .env.local.
//  - Every start: checks the database, the part 4 SQL tables and that a super admin exists
//    (offers to create one).
// Your secrets stay on this computer in .env.local (it is in .gitignore). Nothing is sent anywhere
// except the database and Twilio.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { createRequire } from 'node:module';

const SUPABASE_REF = 'meapxlcqcsafnmrsjwtb';
const POOLER_HOST = 'aws-1-ap-northeast-1.pooler.supabase.com';

export async function setup(root) {
  const require = createRequire(path.join(root, 'package.json'));
  const pg = require('pg');
  const bcrypt = require('bcryptjs');
  const envFile = path.join(root, '.env.local');

  // Line-by-line input that also works when answers are pasted or typed ahead.
  const tty = Boolean(process.stdin.isTTY);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: tty });
  let muted = false;
  rl._writeToOutput = (s) => { if (!muted) rl.output.write(s); };
  const queue = [];
  let waiter = null;
  let closed = false;
  rl.on('line', (l) => { if (waiter) { const w = waiter; waiter = null; w(l); } else queue.push(l); });
  rl.on('close', () => { closed = true; if (waiter) { const w = waiter; waiter = null; w(null); } });
  const ask = async (q, { hidden = false, def = '' } = {}) => {
    process.stdout.write(q + (def ? ` [${def}]` : '') + ': ');
    muted = hidden && tty; // hide typing for passwords where the terminal allows it
    const line = queue.length ? queue.shift() : closed ? null : await new Promise((r) => { waiter = r; });
    if (muted || !tty) process.stdout.write('\n');
    muted = false;
    if (line === null) throw new Error('Setup cancelled (no more input).');
    return line.trim() || def;
  };

  const connect = async (url) => {
    const c = new pg.Client({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? undefined : { rejectUnauthorized: false }, connectionTimeoutMillis: 15000 });
    await c.connect();
    return c;
  };

  try {
    // ------------------------------------------------------------------ 1. create .env.local on first run
    if (!fs.existsSync(envFile)) {
      console.log('\n=== TuitionHub first-time setup (only once) ===');
      console.log('Answers are saved in .env.local on this computer only.\n');

      let dbUrl = '';
      for (;;) {
        const pw = await ask('Supabase password of the database user "tuitionhub_app"', { hidden: true });
        if (!pw) { console.log('  The password is needed. (Supabase: the one you set with "alter role tuitionhub_app ... password")'); continue; }
        dbUrl = `postgresql://tuitionhub_app.${SUPABASE_REF}:${encodeURIComponent(pw)}@${POOLER_HOST}:6543/postgres`;
        process.stdout.write('  Testing database connection... ');
        try { const c = await connect(dbUrl); await c.query('select 1'); await c.end(); console.log('OK'); break; }
        catch (e) { console.log('FAILED: ' + e.message + '\n  Check the password and try again.'); }
      }

      console.log('\nTwilio (for the SMS codes). Find these in console.twilio.com. Press Enter to skip; SMS will not work until you add them to .env.local.');
      const sid = await ask('Twilio Account SID (AC...)');
      let token = '', keySid = '', keySecret = '', verifySid = '';
      if (sid) {
        keySid = await ask('Twilio API Key SID (SK...) - press Enter to use the Auth Token instead');
        if (keySid) keySecret = await ask('Twilio API Key Secret', { hidden: true });
        else token = await ask('Twilio Auth Token', { hidden: true });
        verifySid = await ask('Twilio Verify Service SID (VA...)');
      }

      const env = `# Created by the first-time setup (scripts/setup.mjs). Laptop only - never commit or share this file.
# On Vercel, add the same values under Settings -> Environment Variables (with APP_URL = your Vercel address
# and COOKIE_SECURE=true). Keep DATA_MASTER_KEY the same everywhere, or encrypted client data can't be read.

DATABASE_URL=${dbUrl}
DB_POOL_SIZE=3

APP_URL=http://localhost:5173
COOKIE_SECURE=false
COOKIE_SAMESITE=Strict

JWT_SECRET=${crypto.randomBytes(48).toString('base64')}
DATA_MASTER_KEY=${crypto.randomBytes(32).toString('base64')}
CRON_SECRET=${crypto.randomBytes(24).toString('hex')}

TWILIO_ACCOUNT_SID=${sid}
TWILIO_API_KEY_SID=${keySid}
TWILIO_API_KEY_SECRET=${keySecret}
TWILIO_AUTH_TOKEN=${token}
TWILIO_VERIFY_SERVICE_SID=${verifySid}
`;
      fs.writeFileSync(envFile, env);
      console.log('\nSaved .env.local');
      console.log('IMPORTANT: copy DATA_MASTER_KEY from .env.local somewhere safe. If you lose it, encrypted client data cannot be read.\n');
    }

    // ------------------------------------------------------------------ 2. checks on every start
    process.loadEnvFile(envFile);
    let c;
    try { c = await connect(process.env.DATABASE_URL); }
    catch (e) {
      console.log(`\n[setup] Cannot reach the database: ${e.message}`);
      console.log('[setup] Fix DATABASE_URL in .env.local (or delete .env.local to run the setup again).\n');
      return;
    }
    try {
      await c.query('begin');
      await c.query("select set_config('app.platform', 'on', true)");
      const part4 = (await c.query("select to_regclass('tuitionhub.captcha_challenges') as t")).rows[0].t;
      if (!part4) {
        console.log('\n[setup] ACTION NEEDED: the database is missing the part 4 tables (captcha, rate limits).');
        console.log('[setup] Supabase -> SQL Editor -> paste sql/tuitionhub_part4_serverless.sql -> Run. Then restart.\n');
      }
      const admins = Number((await c.query("select count(*) n from tuitionhub.app_users where institution_id is null and 'SUPER_ADMIN' = any(roles)")).rows[0].n);
      await c.query('commit');
      if (!process.env.TWILIO_ACCOUNT_SID) console.log('[setup] Twilio is not set in .env.local - SMS codes (and so sign-in) will not work yet.');

      if (admins === 0) {
        console.log('\nNo super admin exists yet. Create your own sign-in now (company owner account).');
        const yes = (await ask('Create it now? (y/n)', { def: 'y' })).toLowerCase().startsWith('y');
        if (yes) {
          const name = await ask('Your name');
          const email = await ask('Email');
          let phone = await ask('Mobile number for SMS codes (10 digits)');
          phone = phone.replace(/\D/g, '');
          if (phone.length === 10) phone = '91' + phone;
          phone = '+' + phone;
          let pass = '';
          for (;;) {
            pass = await ask('Password (8+ characters, letters and numbers)', { hidden: true });
            if (pass.length >= 8 && /[A-Za-z]/.test(pass) && /\d/.test(pass)) break;
            console.log('  Too weak, try again.');
          }
          await c.query('begin');
          await c.query("select set_config('app.platform', 'on', true)");
          await c.query(`insert into tuitionhub.app_users (institution_id, name, email, phone, roles, status, password_hash)
            values (null, $1, lower($2), $3, '{SUPER_ADMIN}', 'ACTIVE', $4)`, [name || 'Super Admin', email, phone, await bcrypt.hash(pass, 12)]);
          await c.query('commit');
          console.log(`Super admin ${email} created. Sign in at http://localhost:5173 - the SMS code goes to ${phone.slice(0, 5)}*****${phone.slice(-3)}.\n`);
        }
      }
    } catch (e) {
      await c.query('rollback').catch(() => {});
      console.log(e.message.startsWith('Setup cancelled') ? '[setup] Skipped creating the super admin.' : '[setup] Database check failed: ' + e.message);
    } finally {
      await c.end();
    }
  } finally {
    rl.close();
  }
}
