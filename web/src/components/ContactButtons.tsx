import { useEffect, useRef, useState } from 'react';
import { ChevronDown, MessageCircle, Phone } from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { telLink, whatsappLink } from '@/lib/contact';
import { cn } from '@/lib/utils';

export interface MessageTemplate { label: string; text: string }

interface Props {
  phone?: string | null;
  /** Name of the person being contacted, used in the greeting. */
  name?: string;
  /** Default message. If not given a greeting with the sender and institution is used. */
  message?: string;
  /** Extra ready-made messages shown in a small menu (fee reminder, absent today...). */
  templates?: MessageTemplate[];
  showCall?: boolean;
  size?: 'xs' | 'sm' | 'md';
  /** Icons only (for tables). */
  compact?: boolean;
  className?: string;
}

/** WhatsApp + Call buttons. They open WhatsApp / the phone dialer with the person's number. */
export function ContactButtons({ phone, name, message, templates, showCall = true, size = 'sm', compact, className }: Props) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const inst = user?.institution?.name;
  const greeting = message ?? `Hello${name ? ` ${name.split(' ')[0]}` : ''}, this is ${user?.name ?? ''}${inst ? ` from ${inst}` : ''}.`;
  const wa = whatsappLink(phone, greeting);
  const tel = telLink(phone);
  const pad = size === 'xs' ? 'px-1.5 py-1 text-[11px]' : size === 'md' ? 'px-3 py-2 text-sm' : 'px-2.5 py-1.5 text-xs';
  const ic = size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5';
  const off = 'pointer-events-none opacity-40';
  const title = phone ? undefined : 'No valid mobile number';

  return (
    <div ref={ref} className={cn('relative inline-flex items-center gap-1', className)} onClick={(e) => e.stopPropagation()}>
      <div className="inline-flex">
        <a href={wa ?? undefined} target="_blank" rel="noopener noreferrer" aria-disabled={!wa} title={wa ? `WhatsApp ${name ?? ''}`.trim() : title}
          aria-label={`WhatsApp ${name ?? 'contact'}`}
          className={cn('inline-flex items-center gap-1 rounded-l-lg bg-[#25D366] font-semibold text-white hover:bg-[#1ebe5b]', !templates?.length && 'rounded-r-lg', pad, !wa && off)}>
          <MessageCircle className={ic} />{!compact && 'WhatsApp'}
        </a>
        {!!templates?.length && wa && (
          <button type="button" aria-label="Choose a message" aria-expanded={open} onClick={() => setOpen(!open)} className={cn('rounded-r-lg border-l border-white/40 bg-[#25D366] px-1 text-white hover:bg-[#1ebe5b]')}><ChevronDown className="h-3.5 w-3.5" /></button>
        )}
      </div>
      {showCall && (
        <a href={tel ?? undefined} aria-disabled={!tel} title={tel ? `Call ${name ?? ''}`.trim() : title} aria-label={`Call ${name ?? 'contact'}`}
          className={cn('inline-flex items-center gap-1 rounded-lg bg-white font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50', pad, !tel && off)}>
          <Phone className={ic} />{!compact && 'Call'}
        </a>
      )}
      {open && templates && (
        <div role="menu" className="absolute left-0 top-full z-30 mt-1 w-64 overflow-hidden rounded-lg bg-white py-1 text-left shadow-lg ring-1 ring-slate-200">
          {[{ label: 'Greeting', text: greeting }, ...templates].map((t) => (
            <a key={t.label} role="menuitem" href={whatsappLink(phone, t.text) ?? undefined} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)} className="block px-3 py-2 text-sm hover:bg-slate-50">
              <span className="font-medium text-slate-800">{t.label}</span>
              <span className="line-clamp-2 block text-xs text-slate-500">{t.text}</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
