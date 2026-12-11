import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api';
import { useAuth } from '../../auth';
import { DateSwitch, Empty, ErrorNote } from '../../components/ui';
import { dateKey, hhmm, METHOD, ROLE, som } from '../../format';
import { useLoad } from '../../hooks';

const TABS = [
  ['all', 'Hammasi'],
  ['deleted', 'O‘chirilganlar'],
  ['prices', 'Narxlar'],
  ['bookings', 'Bronlar'],
  ['payments', 'To‘lovlar'],
] as const;

/** Tarix yozuvini odam tushunadigan gapga aylantirish */
function describe(a: string, d: any): { what: string; detail: string; red?: boolean } {
  const room = d.room ? `${d.room} · ` : '';
  const t = (iso: string) => hhmm(iso);
  switch (a) {
    case 'item.add': return { what: 'Qo‘shildi:', detail: `${room}${d.name} × ${d.qty}` };
    case 'item.delete': return { what: 'O‘chirildi:', detail: `${room}${d.name} × ${d.qty} · ${som(d.sum)} so‘m${d.reason ? ` · sababi: ${d.reason}` : ''}`, red: true };
    case 'product.price': return { what: 'Narx o‘zgardi:', detail: `${d.name} · ${som(d.oldPrice)} → ${som(d.newPrice)}` };
    case 'category.price_change': return { what: 'Bo‘lim narxi:', detail: `${d.percent > 0 ? '+' : ''}${d.percent}% · ${d.count} ta mahsulot` };
    case 'product.create': return { what: 'Yangi mahsulot:', detail: `${d.name} · ${som(d.price)}` };
    case 'product.update': return { what: 'Mahsulot:', detail: `${d.name}${d.isActive === false ? ' · sotuvdan olindi' : ''}` };
    case 'booking.create': return { what: 'Bron:', detail: `${room}${d.customer} · ${t(d.startsAt)} · ${d.guests} kishi${d.deposit ? ` · zakalat ${som(d.deposit)}` : ''}` };
    case 'booking.online_request': return { what: 'Saytdan so‘rov:', detail: `${room}${d.customer} · ${t(d.startsAt)} · ${d.guests} kishi` };
    case 'booking.walk_in': return { what: 'Bronsiz keldi:', detail: `${room}${d.customer} · ${d.guests} kishi` };
    case 'booking.update': return { what: 'Bron o‘zgardi:', detail: `${d.customer} · ${d.before.room} ${t(d.before.startsAt)} → ${d.after.room} ${t(d.after.startsAt)}` };
    case 'booking.confirm': return { what: 'Tasdiqlandi:', detail: `${room}${d.customer}` };
    case 'booking.cancel': return { what: 'Bron bekor qilindi:', detail: `${room}${d.customer} · ${d.reason}`, red: true };
    case 'booking.seat': return { what: 'O‘tirish ochildi:', detail: `${room}${d.customer} · ${d.guests} kishi` };
    case 'booking.food_agreed': return { what: 'Ovqat kelishildi:', detail: `${room}${d.customer} · ${d.count} ta mahsulot · ${som(d.total)} so‘m` };
    case 'payment': return { what: 'To‘lov:', detail: `${room}${d.customer} · ${som(d.amount)} so‘m ${METHOD[d.method]?.toLowerCase()}${d.closed ? ' · xona bo‘shatildi' : ''}` };
    case 'settings.update': return { what: 'Sozlama:', detail: `${d.key}: ${d.before} → ${d.after}` };
    case 'user.create': return { what: 'Yangi xodim:', detail: `${d.name} · ${ROLE[d.role]}` };
    case 'user.update': return { what: 'Xodim o‘zgardi:', detail: `${d.name}${d.passwordChanged ? ' · parol/PIN almashtirildi' : ''}` };
    default: return { what: a, detail: JSON.stringify(d) };
  }
}

export function History() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [date, setDate] = useState(params.get('date') ?? dateKey());
  const [type, setType] = useState<string>('all');
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const h = useLoad(() => api<any[]>('/history', { query: { date, type, q: debounced } }), [date, type, debounced]);

  return (
    <>
      <header className="page-head">
        <h1>Tarix</h1>
        {user?.role === 'owner' ? <DateSwitch value={date} onChange={setDate} /> : <span className="muted">Bugun</span>}
        <span className="grow" />
        <label className="search" style={{ width: 280, height: 44 }}>
          <Search size={17} aria-hidden />
          <input type="search" placeholder="Xona, xodim yoki mahsulot" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tarixdan qidirish" />
        </label>
      </header>
      <div className="tabs" role="tablist" style={{ fontSize: 15 }}>
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={type === id} className={type === id ? 'on' : ''} onClick={() => setType(id)}>{label}</button>
        ))}
      </div>
      <ErrorNote error={h.error} />
      <section className="card" style={{ padding: '4px 22px' }}>
        {h.data?.length === 0 && <Empty>Hech narsa topilmadi</Empty>}
        {h.data?.map((x) => {
          const t = describe(x.action, x.data);
          const who = x.actorName ?? 'Mijoz (sayt)';
          return (
            <div key={x.id} style={{ display: 'grid', gridTemplateColumns: '64px 36px 190px 1fr', gap: 12, alignItems: 'center', padding: '13px 0', borderBottom: '1px solid var(--line-soft)' }}>
              <span className="small muted num">{hhmm(x.createdAt)}</span>
              <span style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--block-done)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 600 }}>{who[0]}</span>
              <span className="small" style={{ fontWeight: 500 }}>{who}{x.actorRole && ROLE[x.actorRole] !== who ? ` · ${ROLE[x.actorRole]}` : ''}</span>
              <span style={{ fontSize: 15 }}><b className={t.red ? 'danger' : ''}>{t.what}</b> <span style={{ color: 'var(--ink-2)' }}>{t.detail}</span></span>
            </div>
          );
        })}
      </section>
    </>
  );
}
