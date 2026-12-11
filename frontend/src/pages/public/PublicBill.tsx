import { Bell, Coffee, UtensilsCrossed, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { api } from '../../api';
import { ErrorNote, useToast } from '../../components/ui';
import { som } from '../../format';
import { useLoad } from '../../hooks';

/** Stoldagi QR: mijoz hisobini jonli ko'radi */
export function PublicBill() {
  const token = useParams().token!;
  const toast = useToast();
  const bill = useLoad(() => api(`/public/bill/${token}`), [token]);
  const [menuOpen, setMenuOpen] = useState(false);
  const menu = useLoad(() => (menuOpen ? api<any[]>('/public/menu') : Promise.resolve(null)), [menuOpen]);

  useEffect(() => {
    const s = io({ auth: { billToken: token }, transports: ['websocket', 'polling'] });
    s.on('bill:changed', () => bill.reload());
    return () => {
      s.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const call = async () => {
    try {
      await api(`/public/bill/${token}/call-waiter`, { method: 'POST' });
      toast({ kind: 'ok', text: 'Ofitsiantga xabar berildi' });
    } catch (e: any) {
      toast({ kind: 'error', text: e.message });
    }
  };

  if (bill.error) return <div className="phone"><div className="phone-body"><ErrorNote error={bill.error} /></div></div>;
  const b = bill.data;
  if (!b) return <div className="phone" />;
  const open = b.status === 'seated';

  return (
    <div className="phone">
      <header className="phone-head">
        <Coffee size={28} className="accent" aria-hidden />
        <div className="grow">
          <div className="b" style={{ fontSize: 17 }}>{b.room}</div>
          <div className="muted small">{b.customer}</div>
        </div>
      </header>
      {menuOpen ? (
        <div className="phone-body">
          <div className="row"><h2 className="grow" style={{ fontSize: 20 }}>Menyu</h2><button className="icon-btn" aria-label="Yopish" onClick={() => setMenuOpen(false)}><X size={18} /></button></div>
          {menu.data?.map((c) => (
            <section key={c.id}>
              <div className="section-label">{c.name}</div>
              {c.products.map((p: any) => (
                <div key={p.id} className="row" style={{ padding: '10px 0', borderBottom: '1px solid var(--line-soft)' }}>
                  <span className="grow">{p.name}</span><span className="muted num">{som(p.price)}</span>
                </div>
              ))}
            </section>
          ))}
        </div>
      ) : (
        <div className="phone-body">
          <div>
            <div className="muted">{open ? 'Hozirgacha hisobingiz' : 'Hisob yopilgan'}</div>
            <div className="num" style={{ fontSize: 38, fontWeight: 700, letterSpacing: -0.8 }}>{som(b.total)} <span className="muted" style={{ fontSize: 18, fontWeight: 500 }}>so‘m</span></div>
            {b.paid > 0 && open && <div className="muted small">To‘langan (zakalat): {som(b.paid)} · qoldiq {som(b.due)}</div>}
            {b.serviceFee > 0 && <div className="muted small">Xizmat haqi kiritilgan: {som(b.serviceFee)}</div>}
          </div>
          <section style={{ borderTop: '1px solid #eeebe6' }}>
            {b.lines.map((l: any, i: number) => (
              <div key={i} className="row" style={{ padding: '13px 0', borderBottom: '1px solid var(--line-soft)', fontSize: 15 }}>
                <span className="grow">{l.name} × {l.qty}</span><span className="num">{som(l.sum)}</span>
              </div>
            ))}
            {b.lines.length === 0 && <div className="empty">Hali hech narsa yozilmagan</div>}
            <p className="small muted" style={{ margin: '14px 0 0', lineHeight: 1.45 }}>Ofitsiant nima qo‘shsa, shu yerda darhol ko‘rinadi.</p>
          </section>
          <div className="row" style={{ marginTop: 'auto', position: 'sticky', bottom: 16 }}>
            {open && <button className="btn primary big grow" onClick={call}><Bell size={19} aria-hidden />Ofitsiantni chaqirish</button>}
            <button className={`btn big ${open ? '' : 'grow'}`} onClick={() => setMenuOpen(true)}><UtensilsCrossed size={19} aria-hidden />Menyu</button>
          </div>
        </div>
      )}
    </div>
  );
}
