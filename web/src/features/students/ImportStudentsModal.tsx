import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, FileUp } from 'lucide-react';
import { studentsApi } from '@/api/students';
import { Button, Modal, useToast } from '@/components/ui';
import { apiErrorMessage } from '@/lib/http';
import { downloadBlob, parseCsv } from '@/lib/utils';

const HEADERS = ['firstName', 'lastName', 'class', 'gender', 'phone', 'email', 'joinDate', 'guardianName', 'guardianPhone'];

export function ImportStudentsModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient(); const toast = useToast();
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<{ created: number; errors: { row: number; message: string }[] } | null>(null);
  const imp = useMutation({ mutationFn: () => studentsApi.import(rows), onSuccess: (r) => { setResult(r); qc.invalidateQueries({ queryKey: ['students'] }); toast.success(`${r.created} students imported`); }, onError: (e) => toast.error(apiErrorMessage(e)) });

  const onFile = async (f?: File) => {
    setErr(null); setRows([]); setResult(null);
    if (!f) return;
    if (!/\.csv$/i.test(f.name) || f.size > 2 * 1024 * 1024) return setErr('Please choose a .csv file under 2 MB');
    const data = parseCsv(await f.text());
    const head = (data[0] ?? []).map((h) => h.trim());
    const missing = ['firstName', 'class'].filter((h) => !head.includes(h));
    if (missing.length) return setErr(`Missing columns: ${missing.join(', ')}`);
    if (data.length - 1 > 1000) return setErr('Maximum 1000 students per file');
    setRows(data.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim().slice(0, 120)]))));
  };

  return (
    <Modal open onClose={onClose} title="Import students from CSV" size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Close</Button>{!result && <Button disabled={!rows.length} loading={imp.isPending} onClick={() => imp.mutate()}>Import {rows.length || ''} students</Button>}</>}>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
        <li>Download the template and fill one student per row. Class names must match exactly.</li>
        <li>Save as CSV (Excel: File, Save As, CSV UTF-8) and upload it here.</li>
      </ol>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => downloadBlob(new Blob([HEADERS.join(',') + '\nRahul,Das,Class 10,MALE,9876543210,rahul@mail.com,2026-04-01,Ramesh Das,9437012345\n'], { type: 'text/csv' }), 'students-template.csv')}><Download className="h-4 w-4" />Template</Button>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-dark"><FileUp className="h-4 w-4" />Choose CSV<input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} /></label>
      </div>
      {err && <p className="mt-3 text-sm text-red-600">{err}</p>}
      {rows.length > 0 && !result && (
        <div className="mt-4 max-h-60 overflow-auto rounded-lg border border-slate-200">
          <table className="min-w-full text-xs"><thead className="bg-slate-50"><tr>{HEADERS.map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody>{rows.slice(0, 20).map((r, i) => <tr key={i} className="border-t border-slate-100">{HEADERS.map((h) => <td key={h} className="px-3 py-1.5">{r[h]}</td>)}</tr>)}</tbody></table>
          {rows.length > 20 && <p className="p-2 text-xs text-slate-500">...and {rows.length - 20} more</p>}
        </div>
      )}
      {result && (
        <div className="mt-4 text-sm">
          <p className="font-medium text-green-700">{result.created} students imported.</p>
          {result.errors.length > 0 && <div className="mt-2 rounded-lg bg-red-50 p-3 text-red-700"><p className="font-medium">{result.errors.length} rows skipped:</p><ul className="mt-1 list-disc pl-5 text-xs">{result.errors.slice(0, 30).map((e) => <li key={e.row}>Row {e.row}: {e.message}</li>)}</ul></div>}
        </div>
      )}
    </Modal>
  );
}
