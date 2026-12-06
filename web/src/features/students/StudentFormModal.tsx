import { useEffect } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { studentsApi } from '@/api/students';
import { academicApi } from '@/api/academic';
import { Button, Input, Modal, Select, Textarea, useToast } from '@/components/ui';
import { apiErrorMessage, apiFieldErrors } from '@/lib/http';
import { toISODate } from '@/lib/format';
import type { Student } from '@/types';
import { useAuth } from '@/auth/AuthProvider';

const phone = z.string().regex(/^[6-9]\d{9}$/, '10-digit mobile number');
const schema = z.object({
  firstName: z.string().trim().min(1, 'Required').max(50),
  lastName: z.string().trim().max(50),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  dob: z.string().optional(),
  phone: phone.or(z.literal('')).optional(),
  email: z.string().email('Invalid email').or(z.literal('')).optional(),
  classId: z.string().min(1, 'Select a class'),
  sectionId: z.string().optional(),
  rollNo: z.string().max(10).optional(),
  joinDate: z.string().min(1, 'Required'),
  status: z.enum(['ACTIVE', 'INACTIVE', 'LEFT', 'PASSED_OUT']),
  schoolName: z.string().max(100).optional(),
  address: z.string().max(250).optional(),
  guardians: z.array(z.object({ id: z.string().optional(), relation: z.string().min(1, 'Required'), name: z.string().trim().min(1, 'Required').max(80), phone, email: z.string().email().or(z.literal('')).optional(), isPrimary: z.boolean() })).max(4),
});
type Form = z.infer<typeof schema>;

export function StudentFormModal({ student, onClose, onSaved, defaultClassId, defaultSectionId }: { student?: Student | null; onClose: () => void; onSaved?: (s: Student) => void; defaultClassId?: string; defaultSectionId?: string | null }) {
  const qc = useQueryClient(); const toast = useToast();
  const hasFees = useAuth().hasModule('FEES');
  const { data: classes } = useQuery({ queryKey: ['classes'], queryFn: academicApi.classes });
  const { register, handleSubmit, watch, control, setError, setValue, formState: { errors } } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: student ? { ...student, dob: student.dob ?? '', phone: student.phone ?? '', email: student.email ?? '', sectionId: student.sectionId ?? '', rollNo: student.rollNo ?? '', schoolName: student.schoolName ?? '', address: student.address ?? '', guardians: student.guardians.map((g) => ({ ...g, email: g.email ?? '' })) }
      : { gender: 'MALE', status: 'ACTIVE', joinDate: toISODate(), classId: defaultClassId ?? '', sectionId: defaultSectionId ?? '', guardians: [{ relation: 'Father', name: '', phone: '', email: '', isPrimary: true }] },
  });
  const g = useFieldArray({ control, name: 'guardians' });
  const classId = watch('classId');
  const sections = classes?.find((c) => c.id === classId)?.sections ?? [];
  useEffect(() => { if (!sections.some((s) => s.id === watch('sectionId'))) setValue('sectionId', ''); }, [classId]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useMutation({
    mutationFn: (f: Form) => studentsApi.save({ ...f, id: student?.id, sectionId: f.sectionId || null, photoUrl: student?.photoUrl ?? null } as never),
    onSuccess: (s) => { qc.invalidateQueries({ queryKey: ['students'] }); qc.invalidateQueries({ queryKey: ['student', s.id] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); toast.success(student ? 'Student updated' : `Student added. Admission no. ${s.admissionNo}`); onSaved?.(s); onClose(); },
    onError: (e) => { Object.entries(apiFieldErrors(e)).forEach(([k, m]) => setError(k as keyof Form, { message: m })); toast.error(apiErrorMessage(e)); },
  });

  return (
    <Modal open onClose={onClose} title={student ? `Edit ${student.firstName}` : 'Add student'} size="xl"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={handleSubmit((f) => save.mutate(f))}>{student ? 'Save changes' : 'Add student'}</Button></>}>
      <form className="space-y-5" onSubmit={handleSubmit((f) => save.mutate(f))}>
        <fieldset className="grid gap-3 sm:grid-cols-3">
          <legend className="mb-2 text-sm font-semibold text-slate-800">Class</legend>
          <Select label="Class / Course" required placeholder="Select" options={(classes ?? []).map((c) => ({ value: c.id, label: c.name }))} {...register('classId')} error={errors.classId?.message} />
          <Select label="Section / Batch" placeholder="None" options={sections.map((s) => ({ value: s.id, label: s.name }))} {...register('sectionId')} />
          <Input label="Roll no." {...register('rollNo')} />
        </fieldset>
        <fieldset className="grid gap-3 sm:grid-cols-3">
          <legend className="mb-2 text-sm font-semibold text-slate-800">Student details</legend>
          <Input label="First name" required {...register('firstName')} error={errors.firstName?.message} />
          <Input label="Last name" {...register('lastName')} />
          <Select label="Gender" options={[{ value: 'MALE', label: 'Male' }, { value: 'FEMALE', label: 'Female' }, { value: 'OTHER', label: 'Other' }]} {...register('gender')} />
          <Input label="Date of birth" type="date" max={toISODate()} {...register('dob')} />
          <Input label="Mobile" inputMode="numeric" maxLength={10} {...register('phone')} error={errors.phone?.message} />
          <Input label="Email" type="email" {...register('email')} error={errors.email?.message} />
          <Input label="Joining date" type="date" required {...register('joinDate')} error={errors.joinDate?.message} />
          <Select label="Status" options={[{ value: 'ACTIVE', label: 'Active' }, { value: 'INACTIVE', label: 'Inactive' }, { value: 'LEFT', label: 'Left' }, { value: 'PASSED_OUT', label: 'Passed out' }]} {...register('status')} />
          <Input label="School / College" {...register('schoolName')} />
          <Textarea label="Address" wrapClass="sm:col-span-3" {...register('address')} />
        </fieldset>
        <fieldset>
          <legend className="mb-2 flex w-full items-center justify-between text-sm font-semibold text-slate-800">Parents / Guardians</legend>
          <div className="space-y-3">
            {g.fields.map((f, i) => (
              <div key={f.id} className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-12">
                <Select wrapClass="sm:col-span-2" label="Relation" options={['Father', 'Mother', 'Guardian', 'Brother', 'Sister', 'Other'].map((r) => ({ value: r, label: r }))} {...register(`guardians.${i}.relation`)} />
                <Input wrapClass="sm:col-span-3" label="Name" {...register(`guardians.${i}.name`)} error={errors.guardians?.[i]?.name?.message} />
                <Input wrapClass="sm:col-span-2" label="Mobile" maxLength={10} {...register(`guardians.${i}.phone`)} error={errors.guardians?.[i]?.phone?.message} />
                <Input wrapClass="sm:col-span-3" label="Email" {...register(`guardians.${i}.email`)} error={errors.guardians?.[i]?.email?.message} />
                <div className="flex items-end justify-between gap-2 sm:col-span-2">
                  <label className="flex items-center gap-1.5 pb-2 text-xs"><input type="radio" checked={watch(`guardians.${i}.isPrimary`)} onChange={() => g.fields.forEach((_, j) => setValue(`guardians.${j}.isPrimary`, j === i))} />Fee contact</label>
                  <button type="button" onClick={() => g.remove(i)} className="pb-2 text-slate-400 hover:text-red-600" aria-label="Remove guardian"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
            ))}
          </div>
          {g.fields.length < 4 && <Button size="sm" variant="ghost" className="mt-2" onClick={() => g.append({ relation: 'Mother', name: '', phone: '', email: '', isPrimary: g.fields.length === 0 })}><Plus className="h-3.5 w-3.5" />Add guardian</Button>}
        </fieldset>
        {!student && hasFees && <p className="rounded-lg bg-blue-50 p-3 text-xs text-blue-800">The fee structure of the selected class is applied automatically (one-time, yearly and this month's fees).</p>}
      </form>
    </Modal>
  );
}
