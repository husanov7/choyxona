import { CalendarDays, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { addDays, dateKey, dayLabel } from '../format';

/* O'zbekcha sana va vaqt tanlagichlari — Windows/brauzer tiliga bog'liq emas, 24 soatlik */

export const MONTHS_UZ = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
const WEEK_UZ = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];

/** Tashqariga bosilganda yoki Esc bosilganda yopish */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => ref.current && !ref.current.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);
  return ref;
}

/** Oy kalendari (dushanbadan boshlanadi) */
export function Calendar({ value, onPick, min }: { value: string; onPick: (v: string) => void; min?: string }) {
  const [view, setView] = useState(() => value.slice(0, 7)); // YYYY-MM
  const [y, m] = view.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7; // dushanba = 0
  const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = dateKey();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => `${view}-${String(i + 1).padStart(2, '0')}`)];
  const shift = (n: number) => {
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setView(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  };
  return (
    <div className="cal">
      <div className="cal-head">
        <button type="button" className="icon-btn ghost" aria-label="Oldingi oy" onClick={() => shift(-1)}><ChevronLeft size={18} /></button>
        <span className="b">{MONTHS_UZ[m - 1]} {y}</span>
        <button type="button" className="icon-btn ghost" aria-label="Keyingi oy" onClick={() => shift(1)}><ChevronRight size={18} /></button>
      </div>
      <div className="cal-grid">
        {WEEK_UZ.map((w, i) => <span key={w} className={`cal-wd ${i >= 5 ? 'we' : ''}`}>{w}</span>)}
        {cells.map((c, i) =>
          c ? (
            <button
              key={c}
              type="button"
              disabled={!!min && c < min}
              className={`cal-day ${c === value ? 'on' : ''} ${c === today ? 'today' : ''}`}
              onClick={() => onPick(c)}
              aria-label={dayLabel(c)}
              aria-pressed={c === value}
            >
              {Number(c.slice(8))}
            </button>
          ) : (
            <span key={'e' + i} />
          ),
        )}
      </div>
      <div className="cal-foot">
        {(!min || today >= min) && <button type="button" className="btn" onClick={() => onPick(today)}>Bugun</button>}
        <button type="button" className="btn" onClick={() => onPick(addDays(today, 1))}>Ertaga</button>
      </div>
    </div>
  );
}

function Popover({ open, children, align = 'left' }: { open: boolean; children: ReactNode; align?: 'left' | 'right' }) {
  if (!open) return null;
  return <div className={`popover ${align}`} role="dialog">{children}</div>;
}

/** Forma maydoni: "11-dekabr, payshanba" ko'rinishida, bosilsa kalendar */
export function DateField({ value, onChange, min, disabled, label }: { value: string; onChange: (v: string) => void; min?: string; disabled?: boolean; label: string }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  return (
    <div className="picker-wrap" ref={ref}>
      <button type="button" className="field-btn" disabled={disabled} aria-label={`${label}: ${dayLabel(value)}`} onClick={() => setOpen((o) => !o)}>
        <CalendarDays size={17} aria-hidden />
        <span className="grow">{dayLabel(value)}</span>
      </button>
      <Popover open={open}>
        <Calendar value={value} min={min} onPick={(v) => (onChange(v), setOpen(false))} />
      </Popover>
    </div>
  );
}

const HOURS = Array.from({ length: 17 }, (_, i) => String((i + 8) % 24).padStart(2, '0')); // 08 … 23, 00
const MINUTES = ['00', '15', '30', '45'];

/** 24 soatlik vaqt: avval soat, keyin daqiqa */
export function TimeField({ value, onChange, disabled, label }: { value: string; onChange: (v: string) => void; disabled?: boolean; label: string }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const [h, m] = value.split(':');
  return (
    <div className="picker-wrap" ref={ref}>
      <button type="button" className="field-btn" disabled={disabled} aria-label={`${label}: ${value}`} onClick={() => setOpen((o) => !o)}>
        <Clock size={17} aria-hidden />
        <span className="grow num">{value}</span>
      </button>
      <Popover open={open}>
        <div className="time-pop">
          <div className="small muted">Soat</div>
          <div className="time-grid">
            {HOURS.map((x) => (
              <button key={x} type="button" className={x === h ? 'on' : ''} onClick={() => onChange(`${x}:${m}`)}>{x}</button>
            ))}
          </div>
          <div className="small muted">Daqiqa</div>
          <div className="time-grid four">
            {MINUTES.map((x) => (
              <button key={x} type="button" className={x === m ? 'on' : ''} onClick={() => (onChange(`${h}:${x}`), setOpen(false))}>:{x}</button>
            ))}
          </div>
        </div>
      </Popover>
    </div>
  );
}

/** Sana almashtirgich ichidagi kalendar (Bronlar, Hisobot, Tarix) */
export function DatePopoverLabel({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  return (
    <div className="picker-wrap" ref={ref}>
      <button type="button" className="date-label" onClick={() => setOpen((o) => !o)} aria-label={`Sana: ${dayLabel(value)}. Kalendarni ochish`}>
        {dayLabel(value)}
      </button>
      <Popover open={open}>
        <Calendar value={value} onPick={(v) => (onChange(v), setOpen(false))} />
      </Popover>
    </div>
  );
}

/* ---------- Telefon ---------- */

/** Faqat 9 ta raqam (operator kodi + raqam), +998 o'zi qo'yiladi */
export function phoneDigits(v: string) {
  const t = v.trim();
  // Maydonda doim "+998" turadi — uni raqamlar qatoriga qo'shmaymiz
  let d = (t.startsWith('+998') ? t.slice(4) : t).replace(/\D/g, '');
  // To'liq raqam joylansa (998901234567)
  if (!t.startsWith('+998') && d.length === 12 && d.startsWith('998')) d = d.slice(3);
  return d.slice(0, 9);
}
export function formatPhone(v: string) {
  const d = phoneDigits(v);
  const parts = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean);
  return '+998' + (parts.length ? ' ' + parts.join(' ') : ' ');
}
export const phoneComplete = (v: string) => phoneDigits(v).length === 9;

export function PhoneInput({ value, onChange, label, autoComplete, required }: { value: string; onChange: (v: string) => void; label: string; autoComplete?: string; required?: boolean }) {
  const [touched, setTouched] = useState(false);
  const bad = touched && phoneDigits(value).length > 0 && !phoneComplete(value);
  return (
    <label className="field">
      {label}
      <input
        type="tel"
        inputMode="tel"
        autoComplete={autoComplete}
        required={required}
        placeholder="+998 90 123 45 67"
        value={value}
        aria-invalid={bad}
        style={bad ? { borderColor: 'var(--danger)' } : undefined}
        onChange={(e) => onChange(formatPhone(e.target.value))}
        onFocus={() => {
          if (!value) onChange('+998 ');
        }}
        onBlur={() => setTouched(true)}
      />
      {bad && <span className="small danger">Raqam to‘liq emas: +998 dan keyin 9 ta raqam</span>}
    </label>
  );
}
