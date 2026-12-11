import { Phone, Plus, QrCode, Receipt, Trash2, Users, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, uuid } from '../../api';
import { useAuth } from '../../auth';
import { MenuPicker, type Product } from '../../components/MenuPicker';
import { QrCard } from '../../components/QrCard';
import { BackLink, Empty, ErrorNote, useToast } from '../../components/ui';
import { groupExtras, hhmm, somFull, type LedgerItem } from '../../format';
import { useLoad, useSocketEvent } from '../../hooks';

export type Item = LedgerItem;

/** Hozir o'tirgan xonalar */
export function DaftarIndex() {
  const active = useLoad(() => api<any[]>('/bookings/active'), []);
  useSocketEvent('board:changed', () => active.reload());
  return (
    <>
      <header className="page-head"><h1>Xona daftari</h1></header>
      <div className="muted">Hozir mijozlar o‘tirgan xonalar</div>
      {active.data?.length === 0 && <Empty>Hozir hech qaysi xonada o‘tirish yo‘q. Bron sahifasida “Mijozlar keldi” ni bosing.</Empty>}
      <div className="grid4">
        {active.data?.map((b) => (
          <Link key={b.id} to={`/admin/daftar/${b.id}`} className="card col" style={{ gap: 6 }}>
            <div className="b" style={{ fontSize: 20 }}>{b.roomName}</div>
            <div className="muted small row" style={{ gap: 5 }}><Users size={14} aria-hidden />{b.customerName} · {b.guests} kishi</div>
            <div className="muted small">{hhmm(b.seatedAt ?? b.startsAt)} dan beri</div>
          </Link>
        ))}
      </div>
    </>
  );
}

/** Kim qo'shgan bo'lsa ham, xona hisobiga yoziladi; kelishilganlar alohida ko'rinadi */
export function Daftar() {
  const id = Number(useParams().id);
  const { user } = useAuth();
  const toast = useToast();
  const b = useLoad(() => api(`/bookings/${id}`), [id]);
  const [showQr, setShowQr] = useState(false);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  useSocketEvent('items:changed', () => b.reload(), id);

  const add = async (p: Product) => {
    setError(null);
    try {
      const it = await api(`/bookings/${id}/items`, { method: 'POST', body: { productId: p.id, qty: 1, clientKey: uuid() } });
      b.reload();
      toast({ kind: 'ok', text: `${p.name} yozildi`, action: { label: 'Bekor qilish', run: () => remove(it.id, 'xato bosildi') } });
    } catch (e: any) {
      setError(e.message);
    }
  };
  const remove = async (itemId: number, why?: string) => {
    setError(null);
    try {
      await api(`/bookings/${id}/items/${itemId}`, { method: 'DELETE', body: { reason: why || undefined } });
      setDeleting(null);
      setReason('');
      b.reload();
    } catch (e: any) {
      setError(e.message);
    }
  };

  if (b.error) return <ErrorNote error={b.error} />;
  if (!b.data) return null;
  const d = b.data;
  const items: Item[] = d.items;
  const agreed = items.filter((i) => i.kind === 'agreed' && !i.deletedAt);
  const extras = groupExtras(items.filter((i) => i.kind === 'extra'));
  const total = items.filter((i) => !i.deletedAt).reduce((s, i) => s + i.qty * i.unitPrice, 0);
  const seated = d.status === 'seated';

  return (
    <div className="daftar">
      <section className="daftar-main">
        <header className="page-head">
          <BackLink to="/admin/daftar" />
          <div className="grow">
            <h1>{d.roomName}</h1>
            <div className="muted sub">{d.customerName} · {d.guests} kishi · {hhmm(d.seatedAt ?? d.startsAt)} dan o‘tirishibdi</div>
          </div>
          <button type="button" className="btn" onClick={() => setShowQr((v) => !v)}><QrCode size={17} aria-hidden />Stol uchun QR</button>
        </header>
        {!seated && <div className="note">Bu o‘tirish yopilgan. <Link className="accent b" to={`/admin/hisob/${id}`}>Hisobni ko‘rish</Link></div>}
        {showQr && <section className="card"><QrCard token={d.publicToken} room={d.roomName} /></section>}
        <ErrorNote error={error} />
        <section className="card grow" style={{ padding: '6px 24px 10px' }}>
          <div className="section-label"><Phone size={15} aria-hidden />Ertalab kelishilgan</div>
          {agreed.length === 0 && <div className="muted small" style={{ paddingBottom: 8 }}>Yo‘q</div>}
          {agreed.map((i) => (
            <div key={i.id} className="ledger-row" style={{ gridTemplateColumns: '1fr 70px 130px' }}>
              <span style={{ fontWeight: 500 }}>{i.name}</span>
              <span className="right">{i.qty} ta</span>
              <span className="right muted num">{somFull(i.qty * i.unitPrice)}</span>
            </div>
          ))}
          <div className="section-label" style={{ paddingTop: 20 }}><Plus size={15} aria-hidden />O‘tirish davomida qo‘shilgan</div>
          {extras.length === 0 && <div className="muted small">Hali hech narsa qo‘shilmagan</div>}
          {extras.map((i) => (
            <div key={i.id}>
              <div className="ledger-row" style={{ gridTemplateColumns: '1fr 160px 70px 130px 40px' }}>
                <span className={i.deletedAt ? 'strike' : ''} style={{ fontWeight: 500 }}>{i.name}</span>
                <span className="small muted">{i.createdBy} · {hhmm(i.createdAt)}</span>
                <span className={`right ${i.deletedAt ? 'strike' : ''}`}>{i.qty} ta</span>
                <span className={`right num ${i.deletedAt ? 'strike' : 'muted'}`}>{somFull(i.qty * i.unitPrice)}</span>
                {seated && !i.deletedAt ? (
                  <button type="button" className="icon-btn ghost" aria-label={`${i.name} — o‘chirish`} onClick={() => (setDeleting(i.id), setReason(''))}>
                    <Trash2 size={16} />
                  </button>
                ) : <span />}
              </div>
              {i.deletedAt && <div className="small danger" style={{ paddingBottom: 8 }}>O‘chirildi: {i.deletedBy}{i.deleteReason ? ` — ${i.deleteReason}` : ''}</div>}
              {deleting === i.id && (
                <div className="row" style={{ paddingBottom: 10 }}>
                  <input className="input grow" autoFocus placeholder={i.createdById === user?.id ? 'Sababi (ixtiyoriy)' : 'Sababi'} value={reason} onChange={(e) => setReason(e.target.value)} />
                  <button className="btn danger" disabled={i.createdById !== user?.id && reason.trim().length < 2} onClick={() => remove(i.ids[i.ids.length - 1], reason.trim())}>{i.ids.length > 1 ? 'Bittasini o‘chirish' : 'O‘chirish'}</button>
                  <button className="icon-btn" aria-label="Bekor" onClick={() => setDeleting(null)}><X size={16} /></button>
                </div>
              )}
            </div>
          ))}
        </section>
        <footer className="card totalbar" style={{ padding: '14px 20px' }}>
          <div><div className="muted small">Hozircha jami</div><div className="big-sum num">{somFull(total)}</div></div>
          <Link to={`/admin/hisob/${id}`} className="btn primary"><Receipt size={18} aria-hidden />Hisobni chiqarish</Link>
        </footer>
      </section>
      {seated && (
        <aside className="daftar-side">
          <h2 style={{ fontSize: 18 }}>Qo‘shish</h2>
          <div className="grow" style={{ minHeight: 0 }}>
            <MenuPicker onAdd={add} />
          </div>
        </aside>
      )}
    </div>
  );
}

