import { Plus, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api';
import { DateSwitch, ErrorNote } from '../../components/ui';
import { dateKey, hhmm, hourOf, som } from '../../format';
import { useLoad, useNow, useSocketEvent } from '../../hooks';

const FROM = 10;
const TO = 24;
const SPAN = TO - FROM;

interface BoardBooking {
  id: number;
  startsAt: string;
  estMinutes: number | null;
  guests: number;
  status: 'pending' | 'confirmed' | 'seated' | 'closed';
  deposit: number;
  foodAgreedAt: string | null;
  closedAt: string | null;
  customerName: string;
}
interface BoardRoom {
  id: number;
  name: string;
  capacity: number;
  bookings: BoardBooking[];
}

export function Board() {
  const [date, setDate] = useState(dateKey());
  const nav = useNavigate();
  const now = useNow(60000);
  const board = useLoad(() => api<BoardRoom[]>('/rooms/board', { query: { date } }), [date]);
  const settings = useLoad(() => api<Record<string, number>>('/settings'), []);
  useSocketEvent('board:changed', () => board.reload());

  const block = settings.data?.block_minutes ?? 240;
  const isToday = date === dateKey(now);
  const nowH = hourOf(now);

  function geometry(b: BoardBooking) {
    const startDay = dateKey(new Date(b.startsAt));
    let start = startDay < date ? FROM : hourOf(b.startsAt);
    const dur = (b.estMinutes ?? block) / 60;
    let end = start + dur;
    if (b.status === 'closed' && b.closedAt) end = dateKey(new Date(b.closedAt)) > date ? TO : hourOf(b.closedAt);
    if (b.status === 'seated' && isToday) end = Math.max(end, nowH + 0.25);
    start = Math.max(FROM, start);
    end = Math.min(TO, Math.max(end, start + 0.5));
    return { left: `${((start - FROM) / SPAN) * 100}%`, width: `${((end - start) / SPAN) * 100}%` };
  }

  function label(b: BoardBooking) {
    const title = `${hhmm(b.startsAt)} · ${b.customerName} · ${b.guests} kishi`;
    const sub =
      b.status === 'seated'
        ? b.estMinutes ? `o‘tirishibdi · ~${Math.round(b.estMinutes / 60)} soat` : 'o‘tirishibdi · tugashi noma’lum'
        : b.status === 'pending'
          ? 'saytdan · tasdiqlang'
          : b.status === 'closed'
            ? 'hisob yopilgan'
            : [b.foodAgreedAt ? 'ovqat kelishildi' : 'ovqat so‘ralmagan', b.deposit ? `zakalat ${som(b.deposit)}` : ''].filter(Boolean).join(' · ');
    return { title, sub };
  }

  function open(b: BoardBooking) {
    if (b.status === 'seated') nav(`/admin/daftar/${b.id}`);
    else if (b.status === 'closed') nav(`/admin/hisob/${b.id}`);
    else nav(`/admin/bron/${b.id}`);
  }

  return (
    <>
      <header className="page-head">
        <h1>Bronlar</h1>
        <DateSwitch value={date} onChange={setDate} />
        <span className="grow" />
        <Link to={`/admin/bron/yangi?date=${date}`} className="btn primary">
          <Plus size={18} aria-hidden />
          Yangi bron
        </Link>
      </header>
      <ErrorNote error={board.error} />
      <section className="card flush board">
        <div className="board-inner">
          <div className="board-hours">
            <div className="board-room">Xona</div>
            <div className="board-track" style={{ gridTemplateColumns: `repeat(${SPAN}, minmax(0, 1fr))` }}>
              {Array.from({ length: SPAN }, (_, i) => (
                <span key={i}>{i === 0 ? `${FROM}:00` : FROM + i}</span>
              ))}
            </div>
          </div>
          {(board.data ?? []).map((r) => (
            <div key={r.id} className="board-row">
              <div className="board-room">
                <div className="b" style={{ fontSize: 16 }}>
                  {r.name}
                </div>
                <div className="muted small row" style={{ gap: 5, marginTop: 2 }}>
                  <Users size={13} aria-hidden />
                  {r.capacity} kishigacha
                </div>
              </div>
              <div className="board-track" style={{ backgroundSize: `calc(100% / ${SPAN}) 100%` }}>
                {r.bookings.map((b) => {
                  const l = label(b);
                  return (
                    <button key={b.id} type="button" className={`slot ${b.status}`} style={geometry(b)} onClick={() => open(b)} title={`${l.title} — ${l.sub}`}>
                      <span className="t">{l.title}</span>
                      <span className="s">{l.sub}</span>
                    </button>
                  );
                })}
                {isToday && nowH >= FROM && nowH <= TO && <div className="now-line" style={{ left: `${((nowH - FROM) / SPAN) * 100}%` }} />}
              </div>
            </div>
          ))}
          {board.data?.length === 0 && <div className="empty">Xonalar hali qo‘shilmagan</div>}
        </div>
      </section>
      <div className="legend">
        <span><i className="sw" style={{ background: 'var(--accent)' }} />Mijozlar o‘tiribdi</span>
        <span><i className="sw" style={{ background: 'var(--block)' }} />Bron qilingan</span>
        <span><i className="sw" style={{ background: '#fff', outline: '1.5px dashed var(--warn)' }} />Saytdan, tasdiq kutyapti</span>
        <span><i className="sw" style={{ background: 'var(--block-done)', outline: '1px solid var(--line)' }} />Tugagan</span>
        {isToday && <span><i className="sw" style={{ width: 2, background: 'var(--now)' }} />Hozir, {hhmm(now)}</span>}
      </div>
    </>
  );
}
