import { Banknote, Check, CreditCard, Printer, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api';
import { ErrorNote, PageHeader, useToast } from '../../components/ui';
import { dateTimeShort, hhmm, METHOD, som, somFull } from '../../format';
import { useLoad, useSocketEvent } from '../../hooks';

const METHODS = [
  { id: 'cash', icon: Banknote },
  { id: 'card', icon: CreditCard },
  { id: 'click_payme', icon: Smartphone },
] as const;

export function Bill() {
  const id = Number(useParams().id);
  const nav = useNavigate();
  const toast = useToast();
  const bill = useLoad(() => api(`/bookings/${id}/bill`), [id]);
  const booking = useLoad(() => api(`/bookings/${id}`), [id]);
  const [method, setMethod] = useState<string>('cash');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useSocketEvent('items:changed', () => bill.reload(), id);

  useEffect(() => {
    if (bill.data) setAmount(String(bill.data.due));
  }, [bill.data?.due]); // eslint-disable-line react-hooks/exhaustive-deps

  if (bill.error) return <ErrorNote error={bill.error} />;
  if (!bill.data || !booking.data) return null;
  const b = bill.data;
  const d = booking.data;
  const open = b.status === 'seated';

  const pay = async () => {
    setBusy(true);
    setError(null);
    try {
      const value = Number(amount.replace(/\D/g, ''));
      const r = await api(`/bookings/${id}/payments`, { method: 'POST', body: { method, amount: value || undefined } });
      if (r.closed) {
        toast({ kind: 'ok', text: `${b.room} to‘landi — xona bo‘shadi` });
        nav('/admin');
      } else {
        toast({ kind: 'ok', text: `${som(value)} qabul qilindi. Qoldiq: ${som(r.bill.due)}` });
        bill.reload();
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const end = d.closedAt ? hhmm(d.closedAt) : hhmm(new Date());
  return (
    <>
      <PageHeader title={`Hisob · ${b.room}`} back={open ? `/admin/daftar/${id}` : '/admin/hisoblar'} sub={`${b.customer} · ${d.guests} kishi · ${hhmm(d.seatedAt ?? d.startsAt)} – ${end}`}>
        <button type="button" className="btn no-print" onClick={() => window.print()}><Printer size={18} aria-hidden />Chek chiqarish</button>
      </PageHeader>
      <div className="split">
        <section className="card grow">
          <table className="t">
            <thead>
              <tr><th>Nima olingan</th><th className="r">Soni</th><th className="r">Narxi</th><th className="r">Summa</th></tr>
            </thead>
            <tbody>
              {b.lines.map((l: any, i: number) => (
                <tr key={i}>
                  <td style={{ fontWeight: 500 }}>{l.name}</td>
                  <td className="r num">{l.agreedQty && l.extraQty ? `${l.agreedQty} + ${l.extraQty}` : l.qty}</td>
                  <td className="r muted num">{som(l.unitPrice)}</td>
                  <td className="r num">{som(l.sum)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {(() => {
            const m = b.lines.find((l: any) => l.agreedQty && l.extraQty);
            return m ? <div className="muted small" style={{ paddingTop: 14 }}>«{m.agreedQty} + {m.extraQty}» — ertalab kelishilgani va keyin qo‘shilgani.</div> : null;
          })()}
        </section>
        <aside className="side card col">
          <div className="row"><span className="grow">Jami</span><span className="b num">{som(b.subtotal)}</span></div>
          {b.serviceFee > 0 && <div className="row"><span className="grow">Xizmat haqi ({b.serviceFeePercent}%)</span><span className="b num">+ {som(b.serviceFee)}</span></div>}
          {b.payments.map((p: any) => (
            <div key={p.id} className="row">
              <span className="grow">{p.kind === 'deposit' ? 'Zakalat' : 'To‘langan'} · {METHOD[p.method]} <span className="muted small">{dateTimeShort(p.createdAt)}</span></span>
              <span className="b num">− {som(p.amount)}</span>
            </div>
          ))}
          <div style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>
            <div className="muted small">{open ? 'To‘lanadi' : 'Hisob yopilgan'}</div>
            <div className="num" style={{ fontSize: 38, fontWeight: 700, letterSpacing: -0.8 }}>
              {som(open ? b.due : b.total)} <span className="muted" style={{ fontSize: 18, fontWeight: 500 }}>so‘m</span>
            </div>
          </div>
          {open && (
            <div className="col no-print">
              <div className="muted small">Qanday to‘ladi?</div>
              {METHODS.map(({ id: m, icon: Icon }) => (
                <label key={m} className={`room-opt ${method === m ? 'on' : ''}`} style={{ padding: '0 14px', height: 48 }}>
                  <input type="radio" name="pay" checked={method === m} onChange={() => setMethod(m)} />
                  <Icon size={19} className={method === m ? 'accent' : ''} aria-hidden />
                  <span style={{ fontWeight: 500 }}>{METHOD[m]}</span>
                </label>
              ))}
              <label className="field">Summa (bo‘lib to‘lasa — kamroq yozing)<input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
              <ErrorNote error={error} />
              <button className="btn primary big" disabled={busy || b.due === 0} onClick={pay}>
                <Check size={19} aria-hidden />
                {Number(amount.replace(/\D/g, '')) < b.due ? 'Qisman to‘lovni yozish' : 'To‘landi — xonani bo‘shatish'}
              </button>
            </div>
          )}
          {!open && <div className="note">To‘langan: {somFull(b.paid)}</div>}
        </aside>
      </div>
    </>
  );
}
