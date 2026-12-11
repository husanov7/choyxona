import { AlertTriangle, Check, CheckCircle2, Users, XCircle } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api';
import { DateField, PhoneInput, phoneComplete, TimeField } from '../../components/pickers';
import { ErrorNote, PageHeader, useToast } from '../../components/ui';
import { dateKey, dayLabel, hhmm, toIso } from '../../format';

interface Avail {
  roomId: number;
  name: string;
  capacity: number;
  kind: string;
  available: boolean;
  reason: null | 'too_small' | 'busy';
  clashes: { startsAt: string; customerName: string; status: string }[];
}

const DURATIONS: [number | null, string][] = [[null, 'Aniq emas'], [120, '2 soat'], [180, '3 soat'], [240, '4 soat']];

export function NewBooking() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const [date, setDate] = useState(params.get('date') ?? dateKey());
  const [time, setTime] = useState('19:00');
  const [guests, setGuests] = useState(10);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [seatNow, setSeatNow] = useState(false);
  const [rooms, setRooms] = useState<Avail[] | null>(null);
  const [roomId, setRoomId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+998 ');
  const [deposit, setDeposit] = useState('');
  const [method, setMethod] = useState('cash');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!guests || guests < 1) return;
    const startsAt = seatNow ? new Date().toISOString() : toIso(date, time);
    const t = setTimeout(() => {
      api<Avail[]>('/rooms/availability', { query: { startsAt, guests, minutes: minutes ?? undefined } })
        .then((r) => {
          setRooms(r);
          setRoomId((cur) => (cur && r.find((x) => x.roomId === cur)?.available ? cur : r.find((x) => x.available)?.roomId ?? null));
        })
        .catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [date, time, guests, minutes, seatNow]);

  const chosen = rooms?.find((r) => r.roomId === roomId);
  const past = !seatNow && new Date(toIso(date, time)).getTime() < Date.now() - 10 * 60 * 1000;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!roomId) return setError('Xonani tanlang');
    setBusy(true);
    setError(null);
    try {
      const b = await api('/bookings', {
        method: 'POST',
        body: {
          roomId, guests, customerName: name, customerPhone: phone,
          startsAt: seatNow ? undefined : toIso(date, time), estMinutes: minutes, seatNow,
          deposit: Number(deposit.replace(/\D/g, '')) || 0, depositMethod: method, note: note || undefined,
        },
      });
      toast({ kind: 'ok', text: `${b.roomName}: bron qilindi` });
      nav(seatNow ? `/admin/daftar/${b.id}` : '/admin');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="col" style={{ gap: 20 }}>
      <PageHeader title="Yangi bron" back="/admin" />
      <div className="split">
        <div className="grow col" style={{ gap: 18 }}>
          <section className="card col">
            <div className="row">
              <h2 className="grow">Mijozdan so‘raladi</h2>
              <label className="row small" style={{ gap: 8, cursor: 'pointer' }}>
                <input type="checkbox" checked={seatNow} onChange={(e) => setSeatNow(e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} />
                Bronsiz keldi, hozir o‘tiradi
              </label>
            </div>
            <div className="grid4" style={{ gridTemplateColumns: '1.5fr 1fr 0.9fr 1.1fr' }}>
              <div className="field">
                Qaysi kun?
                <DateField label="Qaysi kun" value={date} min={dateKey()} disabled={seatNow} onChange={setDate} />
              </div>
              <div className="field">
                Soat nechaga?
                <TimeField label="Soat" value={seatNow ? hhmm(new Date()) : time} disabled={seatNow} onChange={setTime} />
              </div>
              <label className="field">
                Necha kishi?
                <span className="with-icon">
                  <Users size={17} aria-hidden />
                  <input type="number" min={1} value={guests || ''} onChange={(e) => setGuests(Number(e.target.value))} />
                </span>
              </label>
              <label className="field">
                Qancha o‘tirishadi?
                <select value={String(minutes)} onChange={(e) => setMinutes(e.target.value === 'null' ? null : Number(e.target.value))}>
                  {DURATIONS.map(([v, l]) => (
                    <option key={l} value={String(v)}>{l}</option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          <section className="card flush" style={{ paddingTop: 8, paddingBottom: 8 }}>
            <h2 style={{ margin: '12px 22px 8px' }}>Shu vaqtga mos xonalar</h2>
            {rooms?.map((r) => {
              const clash = r.clashes[0];
              if (!r.available) {
                return (
                  <div key={r.roomId} className="radio-row off">
                    <span style={{ width: 18 }} />
                    <span className="grow"><span className="b">{r.name}</span><span className="small"> · {r.capacity} kishigacha</span></span>
                    {r.reason === 'too_small' ? (
                      <span className="row small" style={{ gap: 6 }}><XCircle size={17} aria-hidden />{guests} kishiga kichik</span>
                    ) : (
                      <span className="row small warn" style={{ gap: 6 }}>
                        <AlertTriangle size={17} aria-hidden />
                        {clash.status === 'seated' ? `Hozir ${clash.customerName} o‘tiribdi` : `${dayLabel(dateKey(new Date(clash.startsAt))).split(',')[0]} ${hhmm(clash.startsAt)} da ${clash.customerName}`}
                      </span>
                    )}
                  </div>
                );
              }
              return (
                <label key={r.roomId} className={`radio-row ${roomId === r.roomId ? 'on' : ''}`}>
                  <input type="radio" name="room" checked={roomId === r.roomId} onChange={() => setRoomId(r.roomId)} />
                  <span className="grow"><span className="b">{r.name}</span><span className="muted small"> · {r.capacity} kishigacha{r.kind === 'open' ? ' · ochiq joy' : ''}</span></span>
                  <span className="row small accent" style={{ gap: 6 }}><CheckCircle2 size={17} aria-hidden />Bo‘sh</span>
                </label>
              );
            })}
            {rooms && !rooms.some((r) => r.available) && <div className="empty">Bu vaqtga bo‘sh xona yo‘q. Boshqa vaqtni taklif qiling.</div>}
          </section>
        </div>

        <aside className="side card col">
          <h2>Mijoz</h2>
          <label className="field">Ismi<input required value={name} onChange={(e) => setName(e.target.value)} /></label>
          <PhoneInput label="Telefon" required value={phone} onChange={setPhone} />
          <div className="grid2">
            <label className="field">Zakalat (bo‘lsa)<input inputMode="numeric" placeholder="0" value={deposit} onChange={(e) => setDeposit(e.target.value)} /></label>
            <label className="field">To‘lov usuli
              <select value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="cash">Naqd</option><option value="card">Karta</option><option value="click_payme">Click / Payme</option>
              </select>
            </label>
          </div>
          <label className="field">Izoh<textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Tug‘ilgan kun…" /></label>
          {chosen && (
            <div className="note">
              <b>{chosen.name}</b>, {seatNow ? 'hozir' : `${dayLabel(date).toLowerCase()}, ${time}`}, {guests} kishi.
              {!seatNow && <><br />Ertalab ovqat uchun qo‘ng‘iroq ro‘yxatiga tushadi.</>}
            </div>
          )}
          {past && <div className="error-note">Tanlangan vaqt o‘tib ketgan. Sana va soatni tekshiring.</div>}
          <ErrorNote error={error} />
          <button className="btn primary big" disabled={busy || !roomId || past || !phoneComplete(phone) || name.trim().length < 2}>
            <Check size={18} aria-hidden />
            {seatNow ? 'Xonani ochish' : 'Bron qilish'}
          </button>
        </aside>
      </div>
    </form>
  );
}
