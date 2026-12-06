import { Copy, MessageCircle } from 'lucide-react';
import { Button, Modal, useToast } from '@/components/ui';

/** Shows a one-time activation / password link with copy and WhatsApp share. */
export function InviteLinkModal({ name, phone, link, onClose, title = 'Share the login link' }: { name: string; phone?: string; link: string; onClose: () => void; title?: string }) {
  const toast = useToast();
  const digits = (phone ?? '').replace(/\D/g, '');
  const wa = `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(`Hello ${name}, please open this link to set up your TuitionHub login. You will get an SMS code on this number to confirm it is you.\n${link}`)}`;
  return (
    <Modal open onClose={onClose} title={title} size="md" footer={<Button onClick={onClose}>Done</Button>}>
      <p className="text-sm text-slate-600">Send this link to <b>{name}</b>. They confirm with an SMS code on their registered mobile, then choose a password. The link can be used once.</p>
      <div className="mt-3 flex items-center gap-2 rounded-lg bg-slate-50 p-3">
        <p className="flex-1 break-all font-mono text-xs">{link}</p>
        <Button size="sm" variant="secondary" aria-label="Copy link" onClick={() => { void navigator.clipboard?.writeText(link); toast.success('Copied'); }}><Copy className="h-3.5 w-3.5" /></Button>
      </div>
      {digits.length >= 10 && <a href={wa} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-2 rounded-lg bg-[#25D366] px-3 py-2 text-sm font-medium text-white hover:opacity-90"><MessageCircle className="h-4 w-4" />Send on WhatsApp</a>}
    </Modal>
  );
}
