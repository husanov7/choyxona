import { KeyRound, Plus } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api';
import { PhoneInput } from '../../components/pickers';
import { ErrorNote, useToast } from '../../components/ui';
import { ROLE } from '../../format';
import { useLoad } from '../../hooks';

export function Staff() {
  const toast = useToast();
  const users = useLoad(() => api<any[]>('/users'), []);
  const [form, setForm] = useState({ name: '', role: 'waiter', phone: '+998 ', secret: '' });
  const [reset, setReset] = useState<{ id: number; secret: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setError(null);
    try {
      await fn();
      toast({ kind: 'ok', text: ok });
      users.reload();
    } catch (e: any) {
      setError(e.message);
    }
  };
  const isWaiter = form.role === 'waiter';

  return (
    <>
      <header className="page-head"><h1>Xodimlar</h1></header>
      <ErrorNote error={error} />
      <div className="split">
        <section className="card flush grow" style={{ padding: '6px 0' }}>
          {users.data?.map((u) => {
            const w = u.role === 'waiter';
            return (
              <div key={u.id}>
                <div className="list-row">
                  <div className="avatar" style={{ background: u.isActive ? 'var(--accent)' : 'var(--muted)' }}>{u.name[0]}</div>
                  <div className="grow">
                    <div className="b">{u.name}</div>
                    <div className="muted small">{ROLE[u.role]}{u.phone ? ` · ${u.phone}` : ''}{u.isActive ? '' : ' · o‘chirilgan'}</div>
                  </div>
                  <button className="btn" style={{ height: 38 }} onClick={() => setReset(reset?.id === u.id ? null : { id: u.id, secret: '' })}><KeyRound size={16} aria-hidden />{w ? 'PIN' : 'Parol'}</button>
                  <button className="btn" style={{ height: 38 }} onClick={() => run(() => api(`/users/${u.id}`, { method: 'PATCH', body: { isActive: !u.isActive } }), u.isActive ? `${u.name} o‘chirildi` : `${u.name} qaytarildi`)}>{u.isActive ? 'O‘chirish' : 'Qaytarish'}</button>
                </div>
                {reset && reset.id === u.id && (
                  <div className="row" style={{ padding: '0 22px 14px' }}>
                    <input className="input grow" type={w ? 'text' : 'password'} inputMode={w ? 'numeric' : undefined} maxLength={w ? 4 : undefined} placeholder={w ? 'Yangi 4 xonali PIN' : 'Yangi parol (kamida 8 belgi)'} value={reset.secret} onChange={(e) => setReset({ ...reset, secret: e.target.value })} />
                    <button className="btn primary" disabled={w ? !/^\d{4}$/.test(reset.secret) : reset.secret.length < 8}
                      onClick={() => run(async () => { await api(`/users/${u.id}`, { method: 'PATCH', body: w ? { pin: reset.secret } : { password: reset.secret } }); setReset(null); }, 'Saqlandi')}>Saqlash</button>
                  </div>
                )}
              </div>
            );
          })}
        </section>
        <section className="side card col">
          <h2>Yangi xodim</h2>
          <label className="field">Ismi<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="field">Roli
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value, secret: '' })}>
              <option value="waiter">Ofitsiant</option><option value="admin">Administrator</option><option value="owner">Egasi</option>
            </select>
          </label>
          {!isWaiter && <PhoneInput label="Telefon" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} />}
          <label className="field">{isWaiter ? '4 xonali PIN' : 'Parol'}<input type={isWaiter ? 'text' : 'password'} inputMode={isWaiter ? 'numeric' : undefined} maxLength={isWaiter ? 4 : undefined} value={form.secret} onChange={(e) => setForm({ ...form, secret: e.target.value })} /></label>
          <button className="btn primary" disabled={form.name.trim().length < 2 || !form.secret}
            onClick={() => run(async () => {
              await api('/users', { method: 'POST', body: isWaiter ? { name: form.name, role: 'waiter', pin: form.secret } : { name: form.name, role: form.role, phone: form.phone, password: form.secret } });
              setForm({ name: '', role: form.role, phone: '+998 ', secret: '' });
            }, `${form.name} qo‘shildi`)}><Plus size={17} aria-hidden />Qo‘shish</button>
        </section>
      </div>
    </>
  );
}
