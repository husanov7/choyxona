import { CalendarDays, CheckCircle2, Coffee } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { api } from '../../api';
import { ErrorNote, Stepper } from '../../components/ui';
import { addDays, dateKey, dayLabel, dayShort, hhmm, toIso } from '../../format';

const TIMES = ['12:00', '13:00', '15:00', '17:00', '18:00', '19:00', '19:30', '20:00', '21:00'];

interface Room {
  roomId: number;
  name: string;
  capacity: number;
  kind: string;
}

export function PublicBooking() {
  const today = dateKey();
  const days = useMemo(() => [0, 1, 2, 3].map((n) => addDays(today, n)), [today]);
  const [date, setDate] = useState(addDays(today, 1));
  const [time, setTime] = useState('19:00');
  const [guests, setGuests] = useState(10);
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [roomId, setRoomId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+998 ');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const past = new Date(toIso(date, time)).getTime() < Date.now();
  useEffect(() => {
    setRooms(null);
    if (past || guests < 1) return;
    const t = setTimeout(() => {
      api<Room[]>('/public/availability', { query: { startsAt: toIso(date, time), guests } })
        .then((r) => {
          setRooms(r);
          setRoomId((cur) => (r.some((x) => x.roomId === cur) ? cur : r[0]?.roomId ?? null));
        })
        .catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [date, time, guests, past]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setDone(await api('/public/bookings', { method: 'POST', body: { name, phone, startsAt: toIso(date, time), guests, roomId } }));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="phone">
        <div className="phone-body" style={{ alignItems: 'center', textAlign: 'center', justifyContent: 'center' }}>
          <CheckCircle2 size={56} className="accent" aria-hidden />
          <h1 style={{ fontSize: 24 }}>So‘rov yuborildi</h1>
          <p className="muted" style={{ margin: 0, lineHeight: 1.5 }}>
            {done.room}, {dayLabel(dateKey(new Date(done.startsAt))).toLowerCase()}, {hhmm(done.startsAt)}.<br />
            Administrator qo‘ng‘iroq qilib tasdiqlaydi. Ovqatni o‘tirish kuni ertalab kelishamiz.
          </p>
        </div>
      </div>
    );
  }

  return (
    <form className="phone" onSubmit={submit}>
      <header className="phone-head">
        <Coffee size={28} className="accent" aria-hidden />
        <div className="grow">
          <div className="b" style={{ fontSize: 19 }}>Choyxona</div>
          <div className="muted small">Xona bron qilish</div>
        </div>
      </header>
      <div className="phone-body" style={{ gap: 22 }}>
        <section className="col" style={{ gap: 10 }}>
          <h2 style={{ fontSize: 15 }}>Qaysi kun?</h2>
          <div className="day-pick">
            {days.map((k) => {
              const s = dayShort(k);
              return (
                <button key={k} type="button" className={date === k ? 'on' : ''} onClick={() => setDate(k)}>
                  <span className="top">{s.top}</span><span className="d">{s.day}</span>
                </button>
              );
            })}
            <label className={`day-pick-other ${days.includes(date) ? '' : 'on'}`} style={{ position: 'relative', flex: 1, height: 62, borderRadius: 10, border: '1px solid var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'center', background: days.includes(date) ? '#fff' : 'var(--ink)', color: days.includes(date) ? 'inherit' : '#fff' }}>
              {days.includes(date) ? <CalendarDays size={20} aria-hidden /> : <span className="b">{Number(date.slice(8))}</span>}
              <input type="date" aria-label="Boshqa sana" min={today} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} style={{ position: 'absolute', inset: 0, opacity: 0 }} />
            </label>
          </div>
        </section>
        <section className="col" style={{ gap: 10 }}>
          <h2 style={{ fontSize: 15 }}>Soat nechaga?</h2>
          <div className="time-pick">
            {TIMES.map((t) => (
              <button key={t} type="button" className={time === t ? 'on' : ''} onClick={() => setTime(t)}>{t}</button>
            ))}
            <label style={{ gridColumn: 'span 2' }}>
              <input type="time" step={900} aria-label="Boshqa vaqt" value={time} onChange={(e) => e.target.value && setTime(e.target.value)} className="input" style={{ height: 44, textAlign: 'center', borderColor: TIMES.includes(time) ? 'var(--line)' : 'var(--ink)' }} />
            </label>
          </div>
        </section>
        <section className="row">
          <h2 className="grow" style={{ fontSize: 15 }}>Necha kishi?</h2>
          <Stepper label="Kishi soni" value={guests} min={1} onChange={setGuests} />
        </section>
        <section className="col" style={{ gap: 8 }}>
          <h2 style={{ fontSize: 15 }}>Bo‘sh xonalar</h2>
          {past && <div className="muted small">O‘tgan vaqtni tanlab bo‘lmaydi</div>}
          {rooms?.length === 0 && <div className="note">Bu vaqtga bo‘sh xona yo‘q. Boshqa vaqtni tanlang yoki qo‘ng‘iroq qiling.</div>}
          {rooms?.map((r) => (
            <label key={r.roomId} className={`room-opt ${roomId === r.roomId ? 'on' : ''}`}>
              <input type="radio" name="r" checked={roomId === r.roomId} onChange={() => setRoomId(r.roomId)} />
              <span className="grow">
                <span className="b" style={{ display: 'block', fontSize: 16 }}>{r.name}</span>
                <span className="small muted">{r.capacity} kishigacha · {r.kind === 'open' ? 'ochiq joy' : 'yopiq xona'}</span>
              </span>
            </label>
          ))}
        </section>
        <section className="col">
          <label className="field">Ismingiz<input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>
          <label className="field">Telefon<input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" /></label>
        </section>
        <ErrorNote error={error} />
        <div className="col" style={{ gap: 10, marginTop: 'auto' }}>
          <button className="btn primary big block" disabled={busy || !roomId || past}>Bron qilish</button>
          <p className="small muted" style={{ margin: 0, textAlign: 'center', lineHeight: 1.45 }}>Administrator qo‘ng‘iroq qilib tasdiqlaydi.</p>
        </div>
      </div>
    </form>
  );
}
