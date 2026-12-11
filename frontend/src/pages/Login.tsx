import { Coffee, Delete } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth, type User } from '../auth';
import { ErrorNote } from '../components/ui';

export function Login() {
  const { user, signIn } = useAuth();
  const [mode, setMode] = useState<'admin' | 'waiter'>(() => (window.matchMedia('(max-width: 600px)').matches ? 'waiter' : 'admin'));
  if (user) return <Navigate to={user.role === 'waiter' ? '/ofitsiant' : '/admin'} replace />;

  return (
    <div className="login-wrap">
      <div className="login-card col" style={{ gap: 20 }}>
        <div className="row" style={{ gap: 10 }}>
          <Coffee size={30} className="accent" aria-hidden />
          <h1 style={{ fontSize: 24 }}>Choyxona</h1>
        </div>
        <div className="seg-tabs" style={{ padding: 0 }}>
          <button type="button" className={mode === 'admin' ? 'on' : ''} onClick={() => setMode('admin')}>
            Administrator
          </button>
          <button type="button" className={mode === 'waiter' ? 'on' : ''} onClick={() => setMode('waiter')}>
            Ofitsiant
          </button>
        </div>
        {mode === 'admin' ? <PasswordLogin onDone={signIn} /> : <PinLogin onDone={signIn} />}
      </div>
    </div>
  );
}

function PasswordLogin({ onDone }: { onDone: (t: string, u: User) => void }) {
  const [phone, setPhone] = useState('+998 ');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ token: string; user: User }>('/auth/login', { method: 'POST', body: { phone, password } });
      onDone(r.token, r.user);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="card col" onSubmit={submit}>
      <label className="field">
        Telefon
        <input type="tel" autoComplete="username" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </label>
      <label className="field">
        Parol
        <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <ErrorNote error={error} />
      <button className="btn primary big" disabled={busy}>
        Kirish
      </button>
    </form>
  );
}

function PinLogin({ onDone }: { onDone: (t: string, u: User) => void }) {
  const [waiters, setWaiters] = useState<{ id: number; name: string }[]>([]);
  const [who, setWho] = useState<number | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api('/auth/waiters').then(setWaiters).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (pin.length !== 4 || !who) return;
    api<{ token: string; user: User }>('/auth/pin', { method: 'POST', body: { userId: who, pin } })
      .then((r) => onDone(r.token, r.user))
      .catch((e) => {
        setError(e.message);
        setPin('');
      });
  }, [pin, who, onDone]);

  if (!who) {
    return (
      <div className="col">
        <div className="muted">Ismingizni tanlang</div>
        {waiters.map((w) => (
          <button key={w.id} type="button" className="room-card" onClick={() => setWho(w.id)}>
            <div className="avatar">{w.name[0]}</div>
            <span className="b" style={{ fontSize: 17 }}>
              {w.name}
            </span>
          </button>
        ))}
        <ErrorNote error={error} />
      </div>
    );
  }
  const press = (d: string) => setPin((p) => (p.length < 4 ? p + d : p));
  return (
    <div className="col">
      <div className="row">
        <span className="grow b" style={{ fontSize: 18 }}>
          {waiters.find((w) => w.id === who)?.name}
        </span>
        <button type="button" className="btn ghost" onClick={() => (setWho(null), setPin(''), setError(null))}>
          Boshqa xodim
        </button>
      </div>
      <div className="pin-dots" aria-label={`PIN: ${pin.length} ta raqam kiritildi`}>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={i < pin.length ? 'f' : ''} />
        ))}
      </div>
      <ErrorNote error={error} />
      <div className="keypad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} type="button" onClick={() => press(d)}>
            {d}
          </button>
        ))}
        <span />
        <button type="button" onClick={() => press('0')}>
          0
        </button>
        <button type="button" aria-label="O‘chirish" onClick={() => setPin((p) => p.slice(0, -1))}>
          <Delete size={22} />
        </button>
      </div>
    </div>
  );
}
