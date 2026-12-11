import { AlertCircle, Bell, CheckCircle2, ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { addDays } from '../format';
import { DatePopoverLabel } from './pickers';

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
      <DatePopoverLabel value={value} onChange={onChange} />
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
  /** Ikkinchi qator: qayerga, kim */
  sub?: string;
  kind: 'ok' | 'error' | 'info';
  action?: { label: string; run: () => void };
}
const ToastCtx = createContext<(t: Omit<ToastItem, 'id'>) => void>(() => {});
let nextId = 1;

/** Bir vaqtda bitta xabar: yangisi eskisining o'rnini oladi, vaqt qaytadan sanaladi */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<ToastItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const push = useCallback((t: Omit<ToastItem, 'id'>) => {
    clearTimeout(timer.current);
    setItem({ ...t, id: nextId++ });
    timer.current = setTimeout(() => setItem(null), t.action ? 6000 : 3500);
  }, []);
  const Icon = item?.kind === 'error' ? AlertCircle : item?.kind === 'info' ? Bell : CheckCircle2;
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {item && (
          <div key={item.id} className={`toast ${item.kind}`}>
            <Icon size={20} className="toast-ic" aria-hidden />
            <span className="grow">
              <span className="toast-t">{item.text}</span>
              {item.sub && <span className="toast-s">{item.sub}</span>}
            </span>
            {item.action && (
              <button
                type="button"
                onClick={() => {
                  clearTimeout(timer.current);
                  setItem(null);
                  item.action!.run();
                }}
              >
                {item.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);
