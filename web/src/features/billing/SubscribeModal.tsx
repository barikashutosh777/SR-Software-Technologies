import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { ArrowLeft, BadgeCheck, Check, Clock, Copy, Gift, Hourglass, Landmark, ShieldCheck, Smartphone, Tag, XCircle } from 'lucide-react';
import { billingApi, type QuoteInput } from '@/api/billing';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Button, DatePicker, Input, Modal, Select, Spinner, Textarea, useToast } from '@/components/ui';
import { MODULE_INFO } from '@/lib/modules';
import { fmtDate, fmtDateTime, money, toISODate } from '@/lib/format';
import { apiErrorMessage, apiFieldErrors } from '@/lib/http';
import { cn } from '@/lib/utils';
import type { BillingRequest } from '@/types';

/** UPI deep link: opens any UPI app (GPay, PhonePe, Paytm, BHIM) with payee and amount filled in. */
function upiLink(pa: string, pn: string, am: number, tn: string) {
  const q = new URLSearchParams({ pa, pn, am: am.toFixed(2), cu: 'INR', tn: tn.slice(0, 50) });
  return `upi://pay?${q.toString()}`;
}

/**
 * Payment popup for the institution's own subscription.
 * Opens on its own when the free trial or plan has ended; can also be opened any time with "Choose plan".
 * No payment gateway: the institution pays by UPI / bank transfer and submits the UTR. The app owner verifies it.
 */
export function SubscribeModal({ open, onClose, expired }: { open: boolean; onClose: () => void; expired?: boolean }) {
  const { user } = useAuth(); const qc = useQueryClient(); const toast = useToast();
  const sub = user?.institution?.subscription;
  const { data: info, isLoading } = useQuery({ queryKey: ['billing'], queryFn: billingApi.info, enabled: open });
  const [step, setStep] = useState<'plan' | 'pay'>('plan');
  const [q, setQ] = useState<QuoteInput>({ planId: sub?.planId ?? '', cycle: 'YEARLY', periods: 1 });
  const [code, setCode] = useState('');
  const [codeErr, setCodeErr] = useState('');
  const [qr, setQr] = useState('');
  const [f, setF] = useState({ mode: 'UPI' as BillingRequest['mode'], reference: '', paidOn: toISODate(), payerName: user?.name ?? '', note: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState('');

  useEffect(() => { if (info && !info.plans.some((p) => p.id === q.planId)) setQ((x) => ({ ...x, planId: info.plans.find((p) => p.isDefault)?.id ?? info.plans[0]?.id ?? '' })); }, [info]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data: quote, error: quoteErr } = useQuery({ queryKey: ['billingQuote', q], queryFn: () => billingApi.quote(q), enabled: open && !!q.planId, retry: false });
  useEffect(() => { if (quoteErr && q.offerCode) { setCodeErr(apiErrorMessage(quoteErr)); setQ((x) => ({ ...x, offerCode: undefined })); } }, [quoteErr]); // eslint-disable-line react-hooks/exhaustive-deps

  const pay = info?.payment;
  const link = pay?.upiId && quote ? upiLink(pay.upiId, pay.payeeName || info!.companyName, quote.total, `TuitionHub ${user?.institution?.slug ?? ''} ${quote.planName}`) : '';
  useEffect(() => { if (step === 'pay' && link) QRCode.toDataURL(link, { width: 220, margin: 1 }).then(setQr).catch(() => setQr('')); }, [step, link]);

  const submit = useMutation({
    mutationFn: () => billingApi.submit({ ...q, ...f, reference: f.reference.trim() }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['billing'] }); toast.success('Payment submitted. We will activate your plan after checking it.'); setStep('plan'); },
    onError: (e) => { setErrors(apiFieldErrors(e)); toast.error(apiErrorMessage(e)); },
  });
  const cancel = useMutation({ mutationFn: (id: string) => billingApi.cancel(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['billing'] }) });
  const copy = async (k: string, v: string) => { try { await navigator.clipboard.writeText(v); setCopied(k); setTimeout(() => setCopied(''), 1500); } catch { /* blocked */ } };

  const pending = info?.requests.find((r) => r.status === 'PENDING');
  const lastRejected = info?.requests.find((r) => r.status !== 'PENDING');
  const plans = info?.plans ?? [];
  const title = pending ? 'Payment under verification' : expired ? (sub?.isTrial ? 'Your free trial has ended' : 'Your plan has expired') : 'Choose your plan';

  const CopyRow = ({ k, label, v }: { k: string; label: string; v?: string }) => v ? (
    <div className="flex items-center justify-between gap-2 py-1.5 text-sm"><span className="text-slate-500">{label}</span><span className="flex items-center gap-1.5 font-medium text-slate-900">{v}<button type="button" onClick={() => copy(k, v)} className="text-slate-400 hover:text-slate-700" aria-label={`Copy ${label}`}>{copied === k ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}</button></span></div>
  ) : null;

  return (
    <Modal open={open} onClose={onClose} size="xl" title={title}>
      {isLoading || !info ? <Spinner /> : pending ? (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl bg-amber-50 p-4 text-amber-900"><Hourglass className="mt-0.5 h-5 w-5 shrink-0" /><div><p className="font-semibold">We received your payment details</p><p className="text-sm">We usually verify within a few working hours. Your plan starts as soon as it is verified. You can keep viewing your data meanwhile.</p></div></div>
          <dl className="grid gap-x-6 gap-y-1 rounded-xl border border-slate-200 p-4 text-sm sm:grid-cols-2">
            {[['Plan', `${pending.planName} · ${pending.months} month(s)`], ['Amount', money(pending.total)], ['Paid by', `${pending.payerName} on ${fmtDate(pending.paidOn)}`], ['Mode / reference', `${pending.mode.replace('_', ' ')} · ${pending.reference}`], ['Submitted', fmtDateTime(pending.submittedAt)], ['Offer', pending.offerCode ?? '-']].map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-1"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}
          </dl>
          <div className="flex flex-wrap justify-between gap-2"><p className="text-sm text-slate-500">Questions? Call {info.supportPhone} or email {info.supportEmail}.</p><Button variant="ghost" className="text-red-600" loading={cancel.isPending} onClick={() => cancel.mutate(pending.id)}>Cancel and submit again</Button></div>
        </div>
      ) : step === 'plan' ? (
        <div className="space-y-5">
          {expired && <div className="flex items-start gap-3 rounded-xl bg-red-50 p-4 text-red-800"><Clock className="mt-0.5 h-5 w-5 shrink-0" /><p className="text-sm">{sub?.isTrial ? 'Your free trial ended' : 'Your plan ended'} on <b>{fmtDate(sub?.validUntil)}</b>. All your data is safe. You can view it, but adding or changing data is paused until you choose a plan.</p></div>}
          {lastRejected?.status === 'REJECTED' && <div className="flex items-start gap-3 rounded-xl bg-red-50 p-3 text-sm text-red-800"><XCircle className="mt-0.5 h-4 w-4 shrink-0" />Your last payment (ref {lastRejected.reference}) could not be verified: {lastRejected.decisionNote}</div>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg bg-slate-100 p-1" role="radiogroup" aria-label="Billing cycle">
              {(['MONTHLY', 'YEARLY'] as const).map((c) => <button key={c} role="radio" aria-checked={q.cycle === c} onClick={() => setQ({ ...q, cycle: c, periods: 1 })} className={cn('rounded-md px-4 py-1.5 text-sm font-semibold', q.cycle === c ? 'bg-white shadow' : 'text-slate-500')}>{c === 'MONTHLY' ? 'Monthly' : 'Yearly (save more)'}</button>)}
            </div>
            <Select aria-label="Duration" value={String(q.periods)} onChange={(e) => setQ({ ...q, periods: Number(e.target.value) })} options={(q.cycle === 'MONTHLY' ? [1, 3, 6] : [1, 2, 3]).map((n) => ({ value: String(n), label: q.cycle === 'MONTHLY' ? `${n} month${n > 1 ? 's' : ''}` : `${n} year${n > 1 ? 's' : ''}` }))} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {plans.map((p) => (
              <button key={p.id} type="button" onClick={() => setQ({ ...q, planId: p.id })} aria-pressed={q.planId === p.id} className={cn('relative rounded-xl border p-4 text-left transition', q.planId === p.id ? 'border-brand bg-brand-light ring-2 ring-brand' : 'border-slate-200 hover:border-slate-300')}>
                {p.id === sub?.planId && <span className="absolute right-2 top-2"><Badge tone="blue">Current</Badge></span>}
                <p className="pr-12 font-semibold">{p.name}</p>
                <p className="mt-1 text-xl font-bold">{money(q.cycle === 'MONTHLY' ? p.monthlyPrice : p.yearlyPrice)}<span className="text-xs font-normal text-slate-500">/{q.cycle === 'MONTHLY' ? 'mo' : 'yr'}</span></p>
                <ul className="mt-2 space-y-0.5 text-xs text-slate-600">{p.modules.map((m) => <li key={m} className="flex gap-1"><Check className="h-3.5 w-3.5 shrink-0 text-green-600" />{MODULE_INFO[m].label}</li>)}</ul>
              </button>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
            <div>
              <label className="label" htmlFor="bcode">Offer code</label>
              <div className="flex gap-2"><div className="relative flex-1"><Tag className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input id="bcode" className="input pl-9 uppercase" maxLength={20} value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setCodeErr(''); }} placeholder="Have a code?" /></div><Button variant="secondary" disabled={!code.trim()} onClick={() => { setCodeErr(''); setQ({ ...q, offerCode: code.trim() }); }}>Apply</Button></div>
              {codeErr && <p className="mt-1 text-sm text-red-600">{codeErr}</p>}
              {quote?.offerCode && <p className="mt-1 flex items-center gap-1 text-sm text-green-700"><Gift className="h-4 w-4" />{quote.offerTitle} applied</p>}
              {info.offers.length > 0 && !quote?.offerCode && <p className="mt-2 text-xs text-slate-500">Available: {info.offers.map((o) => <button key={o.id} className="mr-2 font-mono font-semibold text-brand hover:underline" onClick={() => { setCode(o.code); setCodeErr(''); setQ({ ...q, offerCode: o.code }); }}>{o.code}</button>)}</p>}
            </div>
            <div className="rounded-xl bg-slate-50 p-4 text-sm">
              {!quote ? <Spinner /> : <>
                <div className="flex justify-between py-0.5"><span className="text-slate-500">{quote.planName} · {quote.months} month(s)</span><span>{money(quote.baseAmount)}</span></div>
                {quote.discount > 0 && <div className="flex justify-between py-0.5 text-green-700"><span>Discount ({quote.discountPercent}%)</span><span>− {money(quote.discount)}</span></div>}
                {quote.gst > 0 && <div className="flex justify-between py-0.5"><span className="text-slate-500">GST ({info.gstPercent}%)</span><span>{money(quote.gst)}</span></div>}
                <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-base font-bold"><span>Total</span><span>{money(quote.total)}</span></div>
                <Button className="mt-3 w-full" onClick={() => setStep('pay')}>Continue to pay {money(quote.total)}</Button>
              </>}
            </div>
          </div>
          <p className="flex items-center gap-1.5 text-xs text-slate-500"><ShieldCheck className="h-4 w-4" />Your data is never deleted when a plan ends. Need help choosing? Call {info.supportPhone}.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <button onClick={() => setStep('plan')} className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" />Change plan</button>
          <div className="rounded-xl bg-brand-light p-3 text-sm"><b>{quote?.planName}</b> for {quote?.months} month(s) · Pay <b className="text-lg">{money(quote?.total ?? 0)}</b> to <b>{pay?.payeeName || info.companyName}</b></div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-4">
              <p className="mb-2 flex items-center gap-2 font-semibold"><Smartphone className="h-4 w-4" />Pay by UPI</p>
              {pay?.upiId ? <>
                {qr && <img src={qr} alt="UPI QR code with the amount filled in" className="mx-auto h-44 w-44 rounded-lg border border-slate-100" />}
                <p className="mt-2 text-center text-xs text-slate-500">Scan with GPay, PhonePe, Paytm or any UPI app</p>
                <a href={link} className="mt-3 block rounded-lg bg-slate-900 py-2 text-center text-sm font-semibold text-white md:hidden">Open UPI app</a>
                <CopyRow k="upi" label="UPI ID" v={pay.upiId} />
              </> : <p className="text-sm text-slate-500">UPI is not set up yet. Use bank transfer.</p>}
            </div>
            <div className="rounded-xl border border-slate-200 p-4">
              <p className="mb-2 flex items-center gap-2 font-semibold"><Landmark className="h-4 w-4" />Bank transfer (NEFT / IMPS)</p>
              <div className="divide-y divide-slate-100"><CopyRow k="an" label="Account name" v={pay?.accountName} /><CopyRow k="ac" label="Account number" v={pay?.accountNumber} /><CopyRow k="ifsc" label="IFSC" v={pay?.ifsc} /><CopyRow k="bank" label="Bank" v={pay?.bankName} /><CopyRow k="amt" label="Amount" v={String(quote?.total ?? '')} /></div>
            </div>
          </div>
          {pay?.instructions && <p className="text-sm text-slate-600">{pay.instructions}</p>}
          <div className="rounded-xl border border-slate-200 p-4">
            <p className="mb-3 flex items-center gap-2 font-semibold"><BadgeCheck className="h-4 w-4 text-green-600" />After paying, enter the details</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label="Paid by" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as BillingRequest['mode'] })} options={[{ value: 'UPI', label: 'UPI' }, { value: 'BANK_TRANSFER', label: 'Bank transfer (NEFT/IMPS/RTGS)' }, { value: 'CHEQUE', label: 'Cheque' }, { value: 'CASH', label: 'Cash (at our office)' }]} />
              <Input label={f.mode === 'UPI' ? 'UPI transaction ID / UTR' : f.mode === 'CHEQUE' ? 'Cheque number' : f.mode === 'CASH' ? 'Receipt number' : 'UTR number'} required maxLength={30} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '') })} error={errors.reference} hint={f.mode === 'UPI' ? '12 digits, shown in your UPI app after payment' : undefined} />
              <DatePicker label="Payment date" value={f.paidOn} max={toISODate()} onChange={(d) => setF({ ...f, paidOn: d })} />
              <Input label="Name of the person who paid" required maxLength={80} value={f.payerName} onChange={(e) => setF({ ...f, payerName: e.target.value })} error={errors.payerName} />
              <Textarea label="Note (optional)" wrapClass="sm:col-span-2" maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
            </div>
            <Button className="mt-3 w-full" disabled={f.reference.length < 6 || f.payerName.trim().length < 2} loading={submit.isPending} onClick={() => submit.mutate()}>I have paid {money(quote?.total ?? 0)}: submit for verification</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
