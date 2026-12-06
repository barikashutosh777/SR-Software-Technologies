import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { authApi } from '@/api/auth';
import { Button, Input, Modal, useToast } from '@/components/ui';
import { apiErrorMessage } from '@/lib/http';
import { passwordRules } from '@/lib/security';
import { PasswordStrength } from './PasswordFields';

const schema = z.object({
  current: z.string().min(1, 'Required'),
  password: z.string().regex(passwordRules.regex, passwordRules.message),
  confirm: z.string(),
}).refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' })
  .refine((v) => v.password !== v.current, { path: ['password'], message: 'New password must be different' });
type Form = z.infer<typeof schema>;

export function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const { register, handleSubmit, reset, watch, setError, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(schema) });
  const close = () => { reset(); onClose(); };
  const submit = async (f: Form) => {
    try { await authApi.changePassword(f.current, f.password); toast.success('Password changed'); close(); }
    catch (e) { setError('current', { message: apiErrorMessage(e) }); }
  };
  return (
    <Modal open={open} onClose={close} title="Change password" size="sm"
      footer={<><Button variant="secondary" onClick={close}>Cancel</Button><Button loading={isSubmitting} onClick={handleSubmit(submit)}>Update</Button></>}>
      <form className="space-y-3" onSubmit={handleSubmit(submit)}>
        <Input label="Current password" type="password" autoComplete="current-password" {...register('current')} error={errors.current?.message} />
        <div><Input label="New password" type="password" autoComplete="new-password" {...register('password')} error={errors.password?.message} /><PasswordStrength value={watch('password') ?? ''} /></div>
        <Input label="Confirm new password" type="password" autoComplete="new-password" {...register('confirm')} error={errors.confirm?.message} />
      </form>
    </Modal>
  );
}
