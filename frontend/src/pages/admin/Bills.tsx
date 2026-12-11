import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import { DateSwitch, Empty, ErrorNote } from '../../components/ui';
import { dateKey, hhmm } from '../../format';
import { useLoad, useSocketEvent } from '../../hooks';

/** Kun bo'yicha o'tirishlar: ochiq va yopilgan hisoblar */
export function Bills() {
  const [date, setDate] = useState(dateKey());
  const list = useLoad(() => api<any[]>('/bookings', { query: { date } }), [date]);
  const active = useLoad(() => api<any[]>('/bookings/active'), []);
  useSocketEvent('board:changed', () => (list.reload(), active.reload()));

  const rows = [...(active.data ?? []), ...(list.data ?? []).filter((b) => b.status === 'closed' || (b.status === 'seated' && !active.data?.some((a) => a.id === b.id)))];
  const unique = rows.filter((b, i) => rows.findIndex((x) => x.id === b.id) === i);

  return (
    <>
      <header className="page-head">
        <h1>Hisoblar</h1>
        <DateSwitch value={date} onChange={setDate} />
      </header>
      <ErrorNote error={list.error} />
      <section className="card flush" style={{ padding: '6px 0' }}>
        {unique.length === 0 && <Empty>Bu kunda hisob yo‘q</Empty>}
        {unique.map((b) => (
          <Link key={b.id} to={`/admin/hisob/${b.id}`} className="list-row">
            <div className="grow">
              <div className="b">{b.roomName} · {b.customerName}</div>
              <div className="muted small">{hhmm(b.seatedAt ?? b.startsAt)}{b.closedAt ? ` – ${hhmm(b.closedAt)}` : ''} · {b.guests} kishi</div>
            </div>
            <span className={b.status === 'closed' ? 'muted small' : 'accent small b'}>{b.status === 'closed' ? 'To‘langan' : 'Ochiq'}</span>
            <ChevronRight size={18} className="muted" aria-hidden />
          </Link>
        ))}
      </section>
    </>
  );
}
