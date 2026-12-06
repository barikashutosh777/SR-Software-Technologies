import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Award, Download, Lightbulb, MessageCircle, Plus, Printer, Star, Target, Trash2, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { performanceApi } from '@/api/performance';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Button, Card, DataTable, EmptyState, Input, Modal, Select, Spinner, StatCard, Textarea, useToast } from '@/components/ui';
import { P } from '@/lib/permissions';
import { fmtDate, titleCase, toISODate } from '@/lib/format';
import { gradeTone, pctTone } from '@/lib/grade';
import { whatsappLink } from '@/lib/contact';
import { apiErrorMessage } from '@/lib/http';
import { cn, exportCsv } from '@/lib/utils';
import type { RatingCriterion, StudentPerformance, StudentRating } from '@/types';
import { StarInput, Stars } from './Stars';

export const CRITERIA: { key: RatingCriterion; label: string }[] = [
  { key: 'UNDERSTANDING', label: 'Understanding of concepts' }, { key: 'HOMEWORK', label: 'Homework & practice' },
  { key: 'PARTICIPATION', label: 'Class participation' }, { key: 'DISCIPLINE', label: 'Discipline & punctuality' }, { key: 'BEHAVIOUR', label: 'Behaviour' },
];
const monthLabel = (p: string) => new Date(Number(p.slice(0, 4)), Number(p.slice(5)) - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' });

/** Builds a short report the teacher can send to the parent on WhatsApp. */
function reportText(name: string, p: StudentPerformance, inst?: string) {
  const o = p.overall;
  const lines = [`*Progress report: ${name}*${inst ? ` (${inst})` : ''}`, `Overall: ${o.average ?? '-'}% (Grade ${o.grade})${o.rank ? `, rank ${o.rank} of ${o.classSize}` : ''}`];
  if (o.improvement !== null) lines.push(`Change: ${o.improvement > 0 ? '+' : ''}${o.improvement} points`);
  p.subjects.filter((s) => s.tests).forEach((s) => lines.push(`- ${s.subjectName}: ${s.average}% (${s.grade})`));
  const last = p.tests.find((t) => t.percent !== null);
  if (last) lines.push(`Latest test: ${last.name}${last.subjectName ? ` (${last.subjectName})` : ''} ${last.marks}/${last.maxMarks}`);
  if (p.rating.average !== null) lines.push(`Teacher rating: ${p.rating.average}/5`);
  if (p.rating.latest?.comment) lines.push(`Teacher's note: ${p.rating.latest.comment}`);
  return lines.join('\n');
}

export function StudentPerformanceTab({ studentId, studentName, guardianPhone }: { studentId: string; studentName: string; guardianPhone?: string }) {
  const { can, user } = useAuth(); const qc = useQueryClient(); const toast = useToast();
  const { data: p, isLoading } = useQuery({ queryKey: ['performance', studentId], queryFn: () => performanceApi.get(studentId) });
  const [subject, setSubject] = useState('');
  const [rate, setRate] = useState(false);
  const del = useMutation({ mutationFn: (id: string) => performanceApi.removeRating(studentId, id), onSuccess: () => { qc.invalidateQueries({ queryKey: ['performance', studentId] }); toast.success('Rating removed'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  const tests = useMemo(() => (p?.tests ?? []).filter((t) => !subject || t.subjectName === subject), [p, subject]);
  if (isLoading || !p) return <Spinner />;
  const o = p.overall;
  const canRate = can(P.EXAM_MANAGE);
  const wa = whatsappLink(guardianPhone, reportText(studentName, p, user?.institution?.name));
  const TrendIcon = o.trend === 'UP' ? TrendingUp : o.trend === 'DOWN' ? TrendingDown : Minus;

  if (!p.tests.length && !p.ratings.length) return (
    <Card><EmptyState icon={Target} title="No test results or ratings yet" message="Marks appear here once tests are entered in Tests & Marks. Teachers can also add a monthly rating." action={canRate && <Button onClick={() => setRate(true)}><Star className="h-4 w-4" />Rate this student</Button>} />{rate && <RatingModal studentId={studentId} studentName={studentName} onClose={() => setRate(false)} />}</Card>
  );

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap justify-end gap-2">
        {wa && <a href={wa} target="_blank" rel="noopener noreferrer"><Button variant="secondary"><MessageCircle className="h-4 w-4 text-[#25D366]" />Send report to parent</Button></a>}
        <Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" />Print report</Button>
        {canRate && <Button onClick={() => setRate(true)}><Star className="h-4 w-4" />Add rating</Button>}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label="Overall score" value={<span className={pctTone(o.average)}>{o.average === null ? '-' : `${o.average}%`}</span>} sub={<Badge tone={gradeTone(o.grade)}>Grade {o.grade}</Badge>} icon={Award} />
        <StatCard label="Improvement" tone={o.trend === 'UP' ? 'green' : o.trend === 'DOWN' ? 'red' : 'yellow'} icon={TrendIcon}
          value={o.improvement === null ? '-' : `${o.improvement > 0 ? '+' : ''}${o.improvement} pts`} sub={o.trend === 'UP' ? 'Improving' : o.trend === 'DOWN' ? 'Going down' : o.trend === 'STEADY' ? 'Steady' : 'Need 2+ months'} />
        <StatCard label="Class rank" value={o.rank ? `#${o.rank}` : '-'} sub={o.classSize ? `of ${o.classSize} students · class avg ${o.classAverage ?? '-'}%` : undefined} icon={Target} />
        <StatCard label="Teacher rating" tone="yellow" icon={Star} value={p.rating.average === null ? '-' : `${p.rating.average}/5`} sub={<Stars value={p.rating.average} size="xs" />} />
        <StatCard label="Tests taken" value={o.testsTaken} sub={o.testsMissed ? <span className="text-red-600">{o.testsMissed} missed</span> : 'None missed'} />
      </div>

      {p.insights.length > 0 && (
        <Card className="p-4">
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><Lightbulb className="h-4 w-4 text-amber-500" />Summary</p>
          <ul className="grid gap-1.5 text-sm text-slate-700 md:grid-cols-2">{p.insights.map((t) => <li key={t} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />{t}</li>)}</ul>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <Card title="Score trend (month by month)">
          <div className="h-64 p-3">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={p.timeline} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} unit="%" />
                <Tooltip formatter={(v) => `${v}%`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="percent" name={studentName.split(' ')[0]} stroke="rgb(var(--brand))" strokeWidth={3} dot={{ r: 4 }} connectNulls />
                <Line type="monotone" dataKey="classAverage" name="Class average" stroke="#94A3B8" strokeDasharray="5 4" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="Subject-wise">
          <ul className="divide-y divide-slate-100">
            {p.subjects.map((s) => (
              <li key={s.subjectName} className="flex items-center gap-3 px-4 py-2.5">
                <div className="w-28 shrink-0"><p className="text-sm font-medium">{s.subjectName}</p><p className="text-[11px] text-slate-500">{s.tests} test{s.tests === 1 ? '' : 's'}</p></div>
                <div className="flex-1"><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={cn('h-full rounded-full', s.average >= 75 ? 'bg-green-500' : s.average >= 50 ? 'bg-amber-400' : 'bg-red-500')} style={{ width: `${s.average}%` }} /></div></div>
                <span className={cn('w-12 text-right text-sm font-semibold', pctTone(s.average))}>{s.tests ? `${s.average}%` : '-'}</span>
                <span className={cn('w-14 text-right text-xs font-medium', s.change === null ? 'text-slate-400' : s.change >= 0 ? 'text-green-600' : 'text-red-600')}>{s.change === null ? '' : `${s.change > 0 ? '▲' : s.change < 0 ? '▼' : ''} ${Math.abs(s.change)}`}</span>
                <Badge tone={gradeTone(s.grade)}>{s.grade}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card title={<div className="flex flex-wrap items-center gap-2"><span>Test results</span><Select aria-label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="All subjects" options={p.subjects.map((s) => ({ value: s.subjectName, label: s.subjectName }))} /></div>}
        actions={<Button size="sm" variant="secondary" onClick={() => exportCsv(`${studentName.replace(/\s+/g, '-')}-results.csv`, tests, [{ header: 'Date', value: (t) => t.date }, { header: 'Test', value: (t) => t.name }, { header: 'Type', value: (t) => titleCase(t.type) }, { header: 'Subject', value: (t) => t.subjectName }, { header: 'Marks', value: (t) => (t.absent ? 'Absent' : t.marks) }, { header: 'Max', value: (t) => t.maxMarks }, { header: '%', value: (t) => t.percent }, { header: 'Grade', value: (t) => t.grade }, { header: 'Class avg %', value: (t) => t.classAverage }, { header: 'Rank', value: (t) => t.rank }, { header: 'Remark', value: (t) => t.remark }])}><Download className="h-3.5 w-3.5" />Export</Button>}>
        <DataTable rows={tests} rowKey={(t) => t.assessmentId} empty={<p className="p-6 text-center text-sm text-slate-500">No tests yet</p>} columns={[
          { header: 'Date', cell: (t) => fmtDate(t.date) },
          { header: 'Test', cell: (t) => <div><p className="font-medium">{t.name}</p><p className="text-xs text-slate-500">{titleCase(t.type)}{t.subjectName ? ` · ${t.subjectName}` : ''}</p></div> },
          { header: 'Marks', cell: (t) => t.absent ? <Badge tone="red">Absent</Badge> : t.marks === null ? <span className="text-slate-400">Not entered</span> : <span className="font-semibold">{t.marks} <span className="font-normal text-slate-400">/ {t.maxMarks}</span></span> },
          { header: '%', cell: (t) => <span className={cn('font-semibold', pctTone(t.percent))}>{t.percent === null ? '-' : `${t.percent}%`}</span> },
          { header: 'Grade', cell: (t) => t.percent === null ? '-' : <Badge tone={gradeTone(t.grade)}>{t.grade}</Badge> },
          { header: 'Class avg', cell: (t) => <span className="text-slate-600">{t.classAverage}%{t.percent !== null && <span className={cn('ml-1 text-xs', t.percent >= t.classAverage ? 'text-green-600' : 'text-red-600')}>({t.percent >= t.classAverage ? '+' : ''}{Math.round((t.percent - t.classAverage) * 10) / 10})</span>}</span> },
          { header: 'Rank', cell: (t) => (t.rank ? `#${t.rank} / ${t.classSize}` : '-') },
          { header: 'Remark', cell: (t) => <span className="text-xs text-slate-500">{t.remark ?? ''}</span> },
        ]} />
      </Card>

      <Card title="Teacher ratings" actions={canRate && <Button size="sm" variant="secondary" onClick={() => setRate(true)}><Plus className="h-3.5 w-3.5" />Add rating</Button>}>
        {p.rating.average !== null && (
          <div className="grid gap-2 border-b border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-5">
            {CRITERIA.map((c) => <div key={c.key} className="rounded-lg bg-slate-50 p-2.5"><p className="text-xs text-slate-500">{c.label}</p><Stars value={p.rating.byCriterion[c.key]} showValue size="xs" /></div>)}
          </div>
        )}
        {!p.ratings.length ? <p className="p-6 text-center text-sm text-slate-500">No ratings yet.</p> : (
          <ul className="divide-y divide-slate-100">
            {p.ratings.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start gap-4 px-4 py-3">
                <div className="w-36"><p className="text-sm font-semibold">{monthLabel(r.period)}</p><Stars value={r.overall} showValue /></div>
                <div className="min-w-[200px] flex-1">
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">{CRITERIA.map((c) => <span key={c.key}>{c.label.split(' ')[0]}: <b>{r.scores[c.key]}</b>/5</span>)}</div>
                  {r.comment && <p className="mt-1 text-sm text-slate-700">“{r.comment}”</p>}
                  <p className="mt-0.5 text-xs text-slate-400">by {r.ratedBy} · {fmtDate(r.createdAt)}</p>
                </div>
                {canRate && (can(P.ACADEMIC_MANAGE) || r.ratedBy === user?.name) && <Button size="sm" variant="ghost" className="text-red-600" aria-label="Delete rating" onClick={() => del.mutate(r.id)}><Trash2 className="h-3.5 w-3.5" /></Button>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {rate && <RatingModal studentId={studentId} studentName={studentName} existing={p.ratings.find((r) => r.period === toISODate().slice(0, 7) && r.ratedBy === user?.name)} onClose={() => setRate(false)} />}
    </div>
  );
}

export function RatingModal({ studentId, studentName, existing, onClose }: { studentId: string; studentName: string; existing?: StudentRating; onClose: () => void }) {
  const qc = useQueryClient(); const toast = useToast();
  const [period, setPeriod] = useState(existing?.period ?? toISODate().slice(0, 7));
  const [scores, setScores] = useState<Record<RatingCriterion, number>>(existing?.scores ?? { UNDERSTANDING: 0, HOMEWORK: 0, PARTICIPATION: 0, DISCIPLINE: 0, BEHAVIOUR: 0 });
  const [comment, setComment] = useState(existing?.comment ?? '');
  const done = Object.values(scores).every((v) => v >= 1);
  const avg = done ? Math.round((Object.values(scores).reduce((a, b) => a + b, 0) / 5) * 10) / 10 : null;
  const m = useMutation({ mutationFn: () => performanceApi.rate(studentId, { period, scores, comment: comment.trim() || undefined }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['performance', studentId] }); toast.success('Rating saved'); onClose(); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  return (
    <Modal open onClose={onClose} title={`Rate ${studentName}`} size="md" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!done} loading={m.isPending} onClick={() => m.mutate()}>Save rating</Button></>}>
      <div className="space-y-3">
        <Input label="Month" type="month" max={toISODate().slice(0, 7)} value={period} onChange={(e) => setPeriod(e.target.value)} hint="One rating per teacher per month. Saving again updates it." />
        <div className="space-y-2 rounded-lg border border-slate-200 p-3">{CRITERIA.map((c) => <StarInput key={c.key} label={c.label} value={scores[c.key]} onChange={(v) => setScores({ ...scores, [c.key]: v })} />)}</div>
        {avg !== null && <p className="flex items-center gap-2 text-sm">Overall: <Stars value={avg} showValue /></p>}
        <Textarea label="Comment for parents (optional)" maxLength={300} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="e.g. Very attentive in class. Should practise numericals daily." />
      </div>
    </Modal>
  );
}
