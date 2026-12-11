import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { dayLabel, addDays } from '../format';

export function BackLink({ to, label = 'Orqaga' }: { to: string; label?: string }) {
  return (
    <Link to={to} className="icon-btn" aria-label={label}>
      <ChevronLeft size={18} />
    </Link>
  );
}

export function PageHeader({ title, back, sub, children }: { title: string; back?: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-head">
      {back && <BackLink to={back} />}
      <div className="grow">
        <h1>{title}</h1>
        {sub && <div className="muted sub">{sub}</div>}
      </div>
      {children}
    </header>
  );
}

export function DateSwitch({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="date-switch">
      <button type="button" aria-label="Oldingi kun" onClick={() => onChange(addDays(value, -1))}>
        <ChevronLeft size={17} />
      </button>
      <label className="date-label">
        {dayLabel(value)}
        <input type="date" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} aria-label="Sana" />
      </label>
      <button type="button" aria-label="Keyingi kun" onClick={() => onChange(addDays(value, 1))}>
        <ChevronRight size={17} />
      </button>
    </div>
  );
}

export function Stepper({ value, onChange, min = 0, label }: { value: number; onChange: (v: number) => void; min?: number; label: string }) {
  return (
    <div className="stepper">
      <button type="button" aria-label={`${label} — kamaytirish`} onClick={() => onChange(Math.max(min, value - 1))}>
        <Minus size={16} />
      </button>
      <input
        inputMode="numeric"
        value={value}
        aria-label={label}
        onChange={(e) => {
          const n = Number(e.target.value.replace(/\D/g, ''));
          onChange(Number.isFinite(n) ? Math.max(min, n) : min);
        }}
      />
      <button type="button" aria-label={`${label} — ko‘paytirish`} onClick={() => onChange(value + 1)}>
        <Plus size={16} />
      </button>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <div className="error-note" role="alert">
      {error}
    </div>
  );
}

/* ---------- Toast ---------- */
interface ToastItem {
  id: number;
  text: string;
  kind: 'ok' | 'error';
  action?: { label: string; run: () => void };
}
const ToastCtx = createContext<(t: Omit<ToastItem, 'id'>) => void>(() => {});
let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((t: Omit<ToastItem, 'id'>) => {
    const id = nextId++;
    setItems([{ ...t, id }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), t.action ? 6000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            <span className="grow">{t.text}</span>
            {t.action && (
              <button
                type="button"
                onClick={() => {
                  t.action!.run();
                  setItems((xs) => xs.filter((x) => x.id !== t.id));
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);
