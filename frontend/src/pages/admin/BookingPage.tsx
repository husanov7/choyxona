import { Check, DoorOpen, Phone, Save, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api';
import { DateField, TimeField } from '../../components/pickers';
import { ErrorNote, PageHeader, useToast } from '../../components/ui';
import { dateKey, dayLabel, hhmm, som, somFull, toIso } from '../../format';
import { useLoad } from '../../hooks';

export function BookingPage() {
  const id = Number(useParams().id);
  const nav = useNavigate();
  const toast = useToast();
  const b = useLoad(() => api(`/bookings/${id}`), [id]);
  const rooms = useLoad(() => api<{ id: number; name: string; capacity: number }[]>('/rooms'), []);
  const [form, setForm] = useState<{ date: string; time: string; guests: number; roomId: number; minutes: string }>();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!b.data) return;
    setForm({ date: dateKey(new Date(b.data.startsAt)), time: hhmm(b.data.startsAt), guests: b.data.guests, roomId: b.data.roomId, minutes: String(b.data.estMinutes ?? '') });
  }, [b.data]);

  if (b.error) return <ErrorNote error={b.error} />;
  if (!b.data || !form) return null;
  const d = b.data;
  const agreed = d.items.filter((i: any) => i.kind === 'agreed' && !i.deletedAt);
  const agreedTotal = agreed.reduce((s: number, i: any) => s + i.qty * i.unitPrice, 0);
  const open = ['pending', 'confirmed'].includes(d.status);

  const act = async (fn: () => Promise<unknown>, ok: string, after?: () => void) => {
    setError(null);
    try {
      await fn();
      toast({ kind: 'ok', text: ok });
      after ? after() : b.reload();
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <>
      <PageHeader title={`${d.roomName} · ${d.customerName}`} back="/admin" sub={`${dayLabel(dateKey(new Date(d.startsAt)))}, ${hhmm(d.startsAt)} · ${d.guests} kishi · ${d.customerPhone}`}>
        {d.status === 'pending' && (
          <button className="btn" onClick={() => act(() => api(`/bookings/${id}/confirm`, { method: 'POST' }), 'Bron tasdiqlandi')}>
            <Check size={18} aria-hidden />Tasdiqlash
          </button>
        )}
        {open && (
          <button className="btn primary" onClick={() => act(() => api(`/bookings/${id}/seat`, { method: 'POST' }), 'Xona daftari ochildi', () => nav(`/admin/daftar/${id}`))}>
            <DoorOpen size={18} aria-hidden />Mijozlar keldi
          </button>
        )}
      </PageHeader>
      <ErrorNote error={error} />
      {d.status === 'pending' && <div className="note">Saytdan kelgan so‘rov. Mijozga qo‘ng‘iroq qilib tasdiqlang.</div>}
      {d.status === 'cancelled' && <div className="error-note">Bekor qilingan</div>}
      {d.status === 'seated' && <Link className="btn primary" to={`/admin/daftar/${id}`}>Xona daftarini ochish</Link>}

      <div className="split">
        <section className="card grow col">
          <div className="row">
            <h2 className="grow">Kelishilgan ovqat</h2>
            {open && <Link className="btn" to={`/admin/ovqat?id=${id}`}><Phone size={17} aria-hidden />{agreed.length ? 'O‘zgartirish' : 'Kelishish'}</Link>}
          </div>
          {agreed.length === 0 ? (
            <div className="muted">Hali kelishilmagan</div>
          ) : (
            <table className="t">
              <tbody>
                {agreed.map((i: any) => (
                  <tr key={i.id}><td>{i.name}</td><td className="r">{i.qty} ta</td><td className="r muted">{som(i.qty * i.unitPrice)}</td></tr>
                ))}
                <tr><td className="b">Jami</td><td /><td className="r b">{somFull(agreedTotal)}</td></tr>
              </tbody>
            </table>
          )}
          {d.deposit > 0 && <div className="muted small">Zakalat: {somFull(d.deposit)}</div>}
          {d.note && <div className="note">{d.note}</div>}
        </section>

        {open && (
          <aside className="side col">
            <section className="card col">
              <h2>Vaqt yoki xonani o‘zgartirish</h2>
              <div className="grid2">
                <div className="field">Kun<DateField label="Kun" value={form.date} min={dateKey()} onChange={(v) => setForm({ ...form, date: v })} /></div>
                <div className="field">Soat<TimeField label="Soat" value={form.time} onChange={(v) => setForm({ ...form, time: v })} /></div>
                <label className="field">Kishi<input type="number" min={1} value={form.guests} onChange={(e) => setForm({ ...form, guests: Number(e.target.value) })} /></label>
                <label className="field">Xona
                  <select value={form.roomId} onChange={(e) => setForm({ ...form, roomId: Number(e.target.value) })}>
                    {rooms.data?.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.capacity})</option>)}
                  </select>
                </label>
              </div>
              <button className="btn" onClick={() => act(() => api(`/bookings/${id}`, { method: 'PATCH', body: { startsAt: toIso(form.date, form.time), guests: form.guests, roomId: form.roomId } }), 'Saqlandi')}>
                <Save size={17} aria-hidden />Saqlash
              </button>
            </section>
            <section className="card col">
              <h2>Bekor qilish</h2>
              <label className="field">Sababi<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Mijoz qo‘ng‘iroq qildi" /></label>
              <button className="btn danger" disabled={reason.trim().length < 2} onClick={() => act(() => api(`/bookings/${id}/cancel`, { method: 'POST', body: { reason } }), 'Bron bekor qilindi', () => nav('/admin'))}>
                <X size={17} aria-hidden />Bronni bekor qilish
              </button>
            </section>
          </aside>
        )}
      </div>
    </>
  );
}
