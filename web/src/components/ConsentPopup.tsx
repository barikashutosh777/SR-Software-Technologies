import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';

/**
 * Data-protection notice and consent (Digital Personal Data Protection Act, 2023).
 * Shown once per browser on the public pages until the visitor chooses. The choice is kept in this
 * browser only (localStorage); change CONSENT_VERSION to ask everyone again after the notice changes.
 */
const CONSENT_KEY = 'th_dpdp_consent';
const CONSENT_VERSION = '2026-12-06';
const CONTACT_EMAIL = 'srsoftwaretechnologies@outlook.com';

export type ConsentChoice = { version: string; accepted: boolean; at: string };

export function readConsent(): ConsentChoice | null {
  try {
    const v = JSON.parse(localStorage.getItem(CONSENT_KEY) ?? 'null') as ConsentChoice | null;
    return v && v.version === CONSENT_VERSION ? v : null;
  } catch {
    return null;
  }
}

function saveConsent(accepted: boolean) {
  try {
    localStorage.setItem(CONSENT_KEY, JSON.stringify({ version: CONSENT_VERSION, accepted, at: new Date().toISOString() }));
  } catch {
    /* private mode: the notice simply shows again next time */
  }
}

export function ConsentPopup() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // Only on public pages, not inside the signed-in app.
    if (window.location.pathname.startsWith('/app')) return;
    if (!readConsent()) setOpen(true);
  }, []);

  if (!open) return null;

  const choose = (accepted: boolean) => {
    saveConsent(accepted);
    setOpen(false);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-900/50 p-3 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-labelledby="consent-title">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600"><ShieldCheck className="h-6 w-6" /></span>
          <h2 id="consent-title" className="text-lg font-bold text-slate-900">Your data and your consent</h2>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-600">
          In line with India's <b>Digital Personal Data Protection Act, 2023 (DPDP Act)</b>, we tell you what we collect and why:
        </p>
        <ul className="mt-3 space-y-2 text-sm leading-relaxed text-slate-600">
          <li>• <b>What we store:</b> your <b>mobile number</b>, name and email when you sign up, sign in or contact us.</li>
          <li>• <b>Why:</b> to send one-time SMS codes (OTP) for secure sign-in, to create and manage your account, and to reply to your requests.</li>
          <li>• <b>What we don't do:</b> we do not sell your data or use it for advertising. SMS codes are sent through our SMS provider only for verification.</li>
          <li>• <b>Your rights:</b> you can ask to see, correct or delete your data, or withdraw consent at any time, by emailing <a className="font-semibold text-indigo-600" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</li>
        </ul>
        <p className="mt-3 text-sm text-slate-600">
          Read the full <a href="/privacy" target="_blank" rel="noopener" className="font-semibold text-indigo-600">Privacy Policy</a>.
        </p>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button onClick={() => choose(false)} className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Decline
          </button>
          <button onClick={() => choose(true)} className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">
            I agree
          </button>
        </div>
        <p className="mt-3 text-xs text-slate-400">If you decline, you can still browse. We will only store your number if you choose to sign up or contact us.</p>
      </div>
    </div>
  );
}