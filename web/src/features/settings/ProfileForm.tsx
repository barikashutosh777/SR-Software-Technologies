import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { institutionApi } from '@/api/institution';
import { useAuth } from '@/auth/AuthProvider';
import { Button, Input, Select, Textarea, useToast } from '@/components/ui';
import { apiErrorMessage } from '@/lib/http';
import type { Institution } from '@/types';

const schema = z.object({
  name: z.string().trim().min(3).max(100),
  type: z.enum(['TUITION', 'COACHING', 'SCHOOL', 'COLLEGE']),
  email: z.string().trim().email(),
  phone: z.string().trim().min(10).max(15),
  address: z.string().trim().max(200).optional(),
  city: z.string().trim().max(60).optional(),
  state: z.string().trim().max(60).optional(),
  pincode: z.string().regex(/^\d{6}$/, '6-digit PIN code').or(z.literal('')).optional(),
});
type Form = z.infer<typeof schema>;

export function ProfileForm({ onSaved, submitLabel = 'Save profile' }: { onSaved?: (i: Institution) => void; submitLabel?: string }) {
  const { user, updateInstitution } = useAuth();
  const toast = useToast();
  const i = user!.institution!;
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { name: i.name, type: i.type, email: i.email, phone: i.phone, address: i.address ?? '', city: i.city ?? '', state: i.state ?? '', pincode: i.pincode ?? '' } });
  const submit = async (f: Form) => {
    try { const r = await institutionApi.updateProfile(f); updateInstitution(r); toast.success('Profile saved'); onSaved?.(r); }
    catch (e) { toast.error(apiErrorMessage(e)); }
  };
  return (
    <form onSubmit={handleSubmit(submit)} className="grid gap-4 sm:grid-cols-2">
      <Input label="Institution name" required {...register('name')} error={errors.name?.message} />
      <Select label="Type" options={[{ value: 'TUITION', label: 'Tuition centre' }, { value: 'COACHING', label: 'Coaching institute' }, { value: 'SCHOOL', label: 'School' }, { value: 'COLLEGE', label: 'College' }]} {...register('type')} />
      <Input label="Official email" type="email" required {...register('email')} error={errors.email?.message} />
      <Input label="Phone" required {...register('phone')} error={errors.phone?.message} />
      <Textarea label="Address" wrapClass="sm:col-span-2" {...register('address')} error={errors.address?.message} />
      <Input label="City" {...register('city')} />
      <Input label="State" {...register('state')} />
      <Input label="PIN code" inputMode="numeric" maxLength={6} {...register('pincode')} error={errors.pincode?.message} />
      <div className="flex items-end justify-end sm:col-span-2"><Button type="submit" loading={isSubmitting}>{submitLabel}</Button></div>
    </form>
  );
}
