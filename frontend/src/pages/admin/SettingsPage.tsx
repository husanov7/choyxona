import { Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { ErrorNote, useToast } from '../../components/ui';
import { useLoad } from '../../hooks';

export function SettingsPage() {
  const toast = useToast();
  const s = useLoad(() => api<Record<string, number>>('/settings'), []);
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (s.data) setForm(Object.fromEntries(Object.entries(s.data).map(([k, v]) => [k, String(v)])));
  }, [s.data]);

  const save = async () => {
    setError(null);
    try {
      await api('/settings', {
        method: 'PATCH',
        body: { block_minutes: Number(form.block_minutes), service_fee_percent: Number(form.service_fee_percent), waiter_delete_minutes: Number(form.waiter_delete_minutes) },
      });
      toast({ kind: 'ok', text: 'Sozlamalar saqlandi' });
      s.reload();
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <>
      <header className="page-head"><h1>Sozlamalar</h1></header>
      <section className="card col" style={{ maxWidth: 560 }}>
        <label className="field">Davomiyligi aytilmagan bron xonani necha daqiqa band qiladi
          <input inputMode="numeric" value={form.block_minutes ?? ''} onChange={(e) => setForm({ ...form, block_minutes: e.target.value })} />
        </label>
        <label className="field">Xizmat haqi, %
          <input inputMode="decimal" value={form.service_fee_percent ?? ''} onChange={(e) => setForm({ ...form, service_fee_percent: e.target.value })} />
        </label>
        <label className="field">Ofitsiant o‘zi yozganini necha daqiqa ichida o‘chira oladi
          <input inputMode="numeric" value={form.waiter_delete_minutes ?? ''} onChange={(e) => setForm({ ...form, waiter_delete_minutes: e.target.value })} />
        </label>
        <ErrorNote error={error} />
        <button className="btn primary" onClick={save}><Save size={17} aria-hidden />Saqlash</button>
      </section>
    </>
  );
}
