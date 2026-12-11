import { Check, Phone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api';
import { MenuPicker, type Product } from '../../components/MenuPicker';
import { DateSwitch, Empty, ErrorNote, Stepper, useToast } from '../../components/ui';
import { dateKey, dateTimeShort, hhmm, som, somFull } from '../../format';
import { useLoad } from '../../hooks';

interface Call {
  id: number;
  roomName: string;
  startsAt: string;
  guests: number;
  customerName: string;
  customerPhone: string;
  foodAgreedAt: string | null;
  agreedTotal: number;
  status: string;
}
interface Line {
  productId: number;
  name: string;
  price: number;
  qty: number;
}

export function Calls() {
  const [params, setParams] = useSearchParams();
  const [date, setDate] = useState(dateKey());
  const calls = useLoad(() => api<Call[]>('/bookings/calls', { query: { date } }), [date]);
  const selected = Number(params.get('id')) || calls.data?.find((c) => !c.foodAgreedAt)?.id || calls.data?.[0]?.id;

  useEffect(() => {
    const id = Number(params.get('id'));
    if (!id) return;
    api(`/bookings/${id}`).then((b) => setDate(dateKey(new Date(b.startsAt)))).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Ovqat kelishish</h1>
          <div className="muted sub">Ertalab qo‘ng‘iroq qilib, telefonda gaplashib yoziladi</div>
        </div>
        <span className="grow" />
        <DateSwitch value={date} onChange={(v) => (setDate(v), setParams({}))} />
      </header>
      <ErrorNote error={calls.error} />
      <div className="split">
        <section className="card flush side" style={{ padding: '8px 0' }}>
          {calls.data?.length === 0 && <Empty>Bu kunga bron yo‘q</Empty>}
          {calls.data?.map((c) => (
            <div key={c.id} className={`list-row ${c.id === selected ? 'sel' : ''}`} style={{ cursor: 'pointer' }} onClick={() => setParams({ id: String(c.id) })}>
              <div className="grow">
                <div className="b" style={{ fontSize: 16 }}>{c.customerName} · {c.roomName}</div>
                <div className="muted small" style={{ marginTop: 3 }}>{hhmm(c.startsAt)} · {c.guests} kishi · {c.customerPhone}</div>
                {c.foodAgreedAt ? (
                  <div className="small accent row" style={{ gap: 5, marginTop: 6 }}><Check size={15} aria-hidden />Kelishildi, {dateTimeShort(c.foodAgreedAt)} · {som(c.agreedTotal)}</div>
                ) : (
                  <div className="small muted" style={{ marginTop: 6 }}>Hali so‘ralmagan</div>
                )}
              </div>
              <a href={`tel:${c.customerPhone}`} className="icon-btn round" style={{ background: 'var(--accent)', borderColor: 'var(--accent)', width: 44, height: 44 }} aria-label={`${c.customerName}ga qo‘ng‘iroq qilish`} onClick={(e) => e.stopPropagation()}>
                <Phone size={18} color="#fff" />
              </a>
            </div>
          ))}
        </section>
        {selected ? <AgreeEditor key={selected} bookingId={selected} onSaved={() => (setParams({ id: String(selected) }), calls.reload())} /> : null}
      </div>
    </>
  );
}

function AgreeEditor({ bookingId, onSaved }: { bookingId: number; onSaved: () => void }) {
  const toast = useToast();
  const b = useLoad(() => api(`/bookings/${bookingId}`), [bookingId]);
  const [lines, setLines] = useState<Line[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!b.data) return;
    setLines(b.data.items.filter((i: any) => i.kind === 'agreed' && !i.deletedAt).map((i: any) => ({ productId: i.productId, name: i.name, price: i.unitPrice, qty: i.qty })));
  }, [b.data]);

  const add = (p: Product) =>
    setLines((ls) => (ls.some((l) => l.productId === p.id) ? ls.map((l) => (l.productId === p.id ? { ...l, qty: l.qty + 1 } : l)) : [...ls, { productId: p.id, name: p.name, price: p.price, qty: 1 }]));
  const total = lines.reduce((s, l) => s + l.qty * l.price, 0);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/bookings/${bookingId}/agreed-items`, { method: 'PUT', body: { items: lines.map((l) => ({ productId: l.productId, qty: l.qty })) } });
      toast({ kind: 'ok', text: 'Kelishilgan ovqat saqlandi' });
      onSaved();
      b.reload();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!b.data) return <div className="grow" />;
  const locked = !['pending', 'confirmed', 'seated'].includes(b.data.status);
  return (
    <div className="grow col" style={{ gap: 16 }}>
      <section className="card col" style={{ gap: 6 }}>
        <div className="row" style={{ marginBottom: 8 }}>
          <h2 className="grow" style={{ fontSize: 20 }}>{b.data.customerName} · {b.data.roomName} · {b.data.guests} kishi</h2>
        </div>
        {lines.length === 0 && <div className="muted">Pastdagi menyudan qo‘shing</div>}
        {lines.map((l) => (
          <div key={l.productId} className="row" style={{ padding: '6px 0', borderBottom: '1px solid var(--line-soft)' }}>
            <span className="grow" style={{ fontSize: 16, fontWeight: 500 }}>{l.name}</span>
            <span className="muted small" style={{ width: 90, textAlign: 'right' }}>{som(l.price)}</span>
            <Stepper label={l.name} value={l.qty} onChange={(v) => setLines((ls) => (v === 0 ? ls.filter((x) => x.productId !== l.productId) : ls.map((x) => (x.productId === l.productId ? { ...x, qty: v } : x))))} />
          </div>
        ))}
        <ErrorNote error={error} />
        <div className="totalbar" style={{ paddingTop: 12 }}>
          <div><div className="muted small">Taxminiy summa</div><div className="big-sum">{somFull(total)}</div></div>
          <button className="btn primary" disabled={busy || locked} onClick={save}><Check size={18} aria-hidden />Kelishildi, saqlash</button>
        </div>
        <div className="muted small">Narx kelishilgan paytdagicha qoladi — keyin menyu narxi o‘zgarsa ham.</div>
      </section>
      {!locked && (
        <section className="card" style={{ height: 460 }}>
          <MenuPicker onAdd={add} />
        </section>
      )}
    </div>
  );
}
