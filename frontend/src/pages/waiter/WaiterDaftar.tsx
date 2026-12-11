import { ChevronLeft, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, uuid } from '../../api';
import { useAuth } from '../../auth';
import { MenuPicker, type Product } from '../../components/MenuPicker';
import { ErrorNote, useToast } from '../../components/ui';
import { groupExtras, hhmm, som } from '../../format';
import { useLoad, useSocketEvent } from '../../hooks';
import type { Item } from '../admin/Daftar';

const WINDOW_MIN = 5;

export function WaiterDaftar() {
  const id = Number(useParams().id);
  const { user } = useAuth();
  const toast = useToast();
  const [view, setView] = useState<'menu' | 'book'>('menu');
  const [error, setError] = useState<string | null>(null);
  const b = useLoad(() => api(`/bookings/${id}`), [id]);
  useSocketEvent('items:changed', () => b.reload(), id);

  const remove = async (itemId: number) => {
    try {
      await api(`/bookings/${id}/items/${itemId}`, { method: 'DELETE', body: { reason: 'xato bosildi' } });
      b.reload();
      toast({ kind: 'ok', text: 'Bekor qilindi' });
    } catch (e: any) {
      toast({ kind: 'error', text: e.message });
    }
  };

  const add = async (p: Product) => {
    setError(null);
    const clientKey = uuid();
    const send = () => api(`/bookings/${id}/items`, { method: 'POST', body: { productId: p.id, qty: 1, clientKey } });
    try {
      // Internet uzilsa bir marta qayta urinadi — clientKey tufayli ikki marta yozilmaydi
      const it = await send().catch((e) => (e.status === 0 ? new Promise((r) => setTimeout(r, 800)).then(send) : Promise.reject(e)));
      b.reload();
      toast({ kind: 'ok', text: `${p.name} yozildi`, action: { label: 'Bekor qilish', run: () => remove(it.id) } });
    } catch (e: any) {
      setError(e.message);
    }
  };

  if (b.error) return <div className="phone"><div className="phone-body"><ErrorNote error={b.error} /></div></div>;
  if (!b.data) return <div className="phone" />;
  const d = b.data;
  const items: Item[] = d.items.filter((i: Item) => !i.deletedAt);
  const total = items.reduce((s, i) => s + i.qty * i.unitPrice, 0);
  const seated = d.status === 'seated';
  const canDelete = (i: Item) => i.kind === 'extra' && i.createdById === user?.id && Date.now() - new Date(i.createdAt).getTime() < WINDOW_MIN * 60000;

  return (
    <div className="phone">
      <header className="phone-head">
        <Link to="/ofitsiant" className="icon-btn ghost" aria-label="Xonalarga qaytish"><ChevronLeft size={22} /></Link>
        <div className="grow">
          <div className="b" style={{ fontSize: 22, letterSpacing: -0.3 }}>{d.roomName}</div>
          <div className="muted small">{d.customerName} · {d.guests} kishi</div>
        </div>
        <div className="right">
          <div className="muted" style={{ fontSize: 12 }}>Jami</div>
          <div className="b num" style={{ fontSize: 17 }}>{som(total)}</div>
        </div>
      </header>
      {!seated && <div className="phone-body"><div className="note">Bu o‘tirish yopilgan.</div></div>}
      {seated && (
        <>
          <div className="seg-tabs">
            <button type="button" className={view === 'menu' ? 'on' : ''} onClick={() => setView('menu')}>Menyu</button>
            <button type="button" className={view === 'book' ? 'on' : ''} onClick={() => setView('book')}>Daftar · {items.length}</button>
          </div>
          {error && <div style={{ padding: '10px 16px 0' }}><ErrorNote error={error} /></div>}
          {view === 'menu' ? (
            <MenuPicker compact onAdd={add} />
          ) : (
            <div style={{ padding: '6px 16px 96px' }}>
              {[...items.filter((i) => i.kind === 'agreed'), ...groupExtras(items.filter((i) => i.kind === 'extra'))].map((i) => ({ ...i, ids: 'ids' in i ? (i as any).ids as number[] : [i.id] })).reverse().map((i) => (
                <div key={i.id} className="row" style={{ minHeight: 56, borderBottom: '1px solid var(--line-soft)' }}>
                  <span className="grow">
                    <span style={{ display: 'block', fontSize: 15 }}>{i.name}</span>
                    <span className="muted" style={{ fontSize: 12 }}>{i.kind === 'agreed' ? 'Kelishilgan · ertalab' : `${i.createdBy} · ${hhmm(i.createdAt)}`}</span>
                  </span>
                  <span className="b">× {i.qty}</span>
                  {canDelete(i) && (
                    <button type="button" className="icon-btn ghost" aria-label={`${i.name} — o‘chirish`} onClick={() => remove(i.ids[i.ids.length - 1])}><Trash2 size={17} /></button>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
