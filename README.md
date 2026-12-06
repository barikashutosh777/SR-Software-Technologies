# TuitionHub: one app (web + API)

This one folder holds the whole product:

- `web/`: the React web app (Vite).
- `app/`, `lib/`, `handlers/`: the API at `/api/v1` (Next.js). It has the same endpoints, database and data formats as the Spring Boot API.

On Vercel it is **one project and one address**, for example `https://tuitionhub.vercel.app`. The pages and `/api/v1` share that address, so the sign-in cookie just works and there is no CORS setup.

---

## 1. Database: run once in Supabase

Parts 1–3 are already run. In Supabase, open **SQL Editor**, paste `sql/tuitionhub_part4_serverless.sql` and press **Run**. It is safe to run more than once.

## 2. Run it in VS Code

Open the `tuitionhub-app` folder in VS Code, then open a terminal (**Terminal → New Terminal**):

```bash
npm install      # installs the API and the web app (web/ is installed automatically)
npm run dev
```

**The first `npm run dev` asks a few questions** in the terminal:
- the `tuitionhub_app` database password (it tests the connection),
- your Twilio values,
- your super admin name, email, mobile and password.

It generates `JWT_SECRET` and `DATA_MASTER_KEY` on your laptop and saves everything in `.env.local`. After that, `npm run dev` just starts. To redo the setup, delete `.env.local`.

Open **http://localhost:5173**. The web app reloads as you edit. API calls go to the API on port 8080, and both are shown in the same terminal as `[web]` and `[api]`.

What to put in `.env.local` on your laptop:
- `DATABASE_URL`: the Supabase **transaction pooler** URL (port 6543), user `tuitionhub_app.meapxlcqcsafnmrsjwtb`, with your tuitionhub_app password.
- `JWT_SECRET`: run `openssl rand -base64 64`.
- `DATA_MASTER_KEY`: run `openssl rand -base64 32`. **Keep a copy safe.** Without it, encrypted client data can't be read.
- `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`, `TWILIO_VERIFY_SERVICE_SID`.
- `APP_URL=http://localhost:5173` and `COOKIE_SECURE=false`. These are for the laptop only.

To check the full production build locally, run `npm run build`, then `npm start`, and open http://localhost:8080.

## 3. Create your super admin (once)

With `.env.local` filled in:

```bash
ADMIN_NAME="Your Name" ADMIN_EMAIL="you@srsoft.in" ADMIN_PHONE="+919876543210" ADMIN_PASSWORD="Strong2026Pass" npm run create-admin
```

It reads `DATABASE_URL` from `.env.local`. On Windows PowerShell, set the values first, for example `$env:ADMIN_EMAIL="you@srsoft.in"` for each one, then run `npm run create-admin`. The phone must be one Twilio can send to. A Twilio trial account sends only to numbers you verified in the Twilio console.

## 4. Deploy to Vercel

**Option A: GitHub**
1. Push this folder to a GitHub repo. `.gitignore` already leaves out `.env.local`, `node_modules` and the build output.
2. In Vercel, choose **Add New → Project**, import the repo and name it `tuitionhub`. Vercel detects Next.js; keep the default build settings.
3. Before you press Deploy, open **Environment Variables** and add everything from `.env.example`, with:
   - `APP_URL=https://tuitionhub.vercel.app` (your real Vercel address)
   - `COOKIE_SECURE=true`
   - `CRON_SECRET`: any long random string
4. Press **Deploy**.

**Option B: from VS Code, without GitHub**

```bash
npx vercel          # first time: log in and answer the questions (accept the defaults)
npx vercel --prod
```

Add the environment variables in the Vercel dashboard (**Settings → Environment Variables**), then run `npx vercel --prod` again.

**Check that it works:**
- `https://<your-app>.vercel.app/api/health` should say UP.
- `https://<your-app>.vercel.app` should open the web app. Sign in with your super admin and the SMS code.

`vercel.json` runs the API in **Tokyo (hnd1)**, next to your Supabase database, and runs a daily clean-up job.

## 5. Logs

Go to **Vercel → your project → Logs**. Each line looks like `INFO [requestId|userId] LOGIN step 2: ...`. Every error the app shows includes a `requestId` you can search for here.

## 6. Moving to Spring Boot later

Run the Spring Boot API with the **same `JWT_SECRET`, `DATA_MASTER_KEY`**, Twilio values and database. Then send `/api/*` to it:
- either deploy only the web app and forward `/api/*` to the Java server,
- or put both behind one domain with nginx.

Passwords, encrypted data and search tokens are identical in both backends.

## Not built yet

Accounts, captcha, SMS codes, the company console (team, institutions, plans, payment approval, website), institution users and invites, billing and the audit log all work.

Students, fee collection, attendance, staff payroll and the other day-to-day modules have database tables but **no API yet**, so those screens will show errors or stay empty.
