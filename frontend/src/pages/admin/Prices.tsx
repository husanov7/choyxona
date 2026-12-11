import { Plus, Search, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api';
import { ErrorNote, useToast } from '../../components/ui';
import { dateTimeShort, som } from '../../format';
import { useLoad } from '../../hooks';

interface P {
  id: number;
  name: string;
  price: number;
  categoryId: number;
  isActive: boolean;
  updatedAt: string;
}
interface C {
  id: number;
  name: string;
  products: P[];
}

export function Prices() {
  const toast = useToast();
  const menu = useLoad(() => api<C[]>('/menu', { query: { all: 1 } }), []);
  const [cat, setCat] = useState<number | 'all'>('all');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [bump, setBump] = useState<{ percent: string; roundTo: string } | null>(null);
  const [adding, setAdding] = useState<{ name: string; price: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const history = useLoad(() => (sel ? api<any[]>(`/menu/products/${sel}/price-history`) : Promise.resolve([])), [sel]);

  const all = (menu.data ?? []).flatMap((c) => c.products);
  const needle = q.trim().toLowerCase();
  const list = needle ? all.filter((p) => p.name.toLowerCase().includes(needle)) : cat === 'all' ? all : all.filter((p) => p.categoryId === cat);
  const selected = all.find((p) => p.id === sel);
  const catName = cat === 'all' ? 'Hammasi' : menu.data?.find((c) => c.id === cat)?.name;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setError(null);
    try {
      await fn();
      toast({ kind: 'ok', text: ok });
      await menu.reload();
      history.reload();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const savePrice = (p: P) => {
    const raw = drafts[p.id];
    if (raw === undefined) return;
    const v = Number(raw.replace(/\D/g, ''));
    setDrafts(({ [p.id]: _, ...rest }) => rest);
    if (!Number.isFinite(v) || v === p.price) return;
    setSel(p.id);
    run(() => api(`/menu/products/${p.id}`, { method: 'PATCH', body: { price: v } }), `${p.name}: ${som(p.price)} → ${som(v)}`);
  };

  return (
    <>
      <header className="page-head">
        <h1 className="grow">Menyu va narxlar</h1>
        <label className="search" style={{ width: 260, height: 44 }}>
          <Search size={17} aria-hidden />
          <input type="search" placeholder="Mahsulot qidirish" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Mahsulot qidirish" />
        </label>
        {cat !== 'all' && (
          <button className="btn primary" onClick={() => setAdding({ name: '', price: '' })}><Plus size={17} aria-hidden />Mahsulot</button>
        )}
      </header>
      <ErrorNote error={error} />
      <div className="split">
        <nav aria-label="Bo‘limlar" className="col" style={{ width: 180, gap: 2, flexShrink: 0 }}>
          {[{ id: 'all' as const, name: 'Hammasi', n: all.length }, ...(menu.data ?? []).map((c) => ({ id: c.id, name: c.name, n: c.products.length }))].map((c) => (
            <button key={c.id} type="button" onClick={() => (setCat(c.id), setQ(''), setBump(null), setAdding(null))} className={`nav-link ${cat === c.id ? 'on' : ''}`} style={{ border: 0, justifyContent: 'space-between', background: cat === c.id ? 'var(--surface)' : 'transparent' }}>
              {c.name}<span className="small muted">{c.n}</span>
            </button>
          ))}
        </nav>

        <section className="card flush grow">
          <div className="row" style={{ padding: '14px 20px', borderBottom: '1px solid #eeebe6' }}>
            <span className="grow b">{needle ? `Qidiruv: “${q}”` : catName}</span>
            {cat !== 'all' && !needle && (
              <button className="btn" style={{ height: 38 }} onClick={() => setBump(bump ? null : { percent: '10', roundTo: '500' })}><TrendingUp size={16} aria-hidden />Bo‘limga % qo‘shish</button>
            )}
          </div>
          {bump && cat !== 'all' && (
            <div className="row wrap" style={{ padding: '12px 20px', background: 'var(--bg)' }}>
              <label className="field" style={{ width: 120 }}>Foiz (%)<input inputMode="decimal" value={bump.percent} onChange={(e) => setBump({ ...bump, percent: e.target.value })} /></label>
              <label className="field" style={{ width: 160 }}>Yaxlitlash (so‘m)<input inputMode="numeric" value={bump.roundTo} onChange={(e) => setBump({ ...bump, roundTo: e.target.value })} /></label>
              <span className="grow small muted" style={{ alignSelf: 'end', paddingBottom: 12 }}>{catName} bo‘limidagi hamma narx o‘zgaradi. Yozib bo‘lingan buyurtmalar eski narxda qoladi.</span>
              <button className="btn primary" style={{ alignSelf: 'end' }} onClick={() => run(async () => {
                const r = await api(`/menu/categories/${cat}/price-change`, { method: 'POST', body: { percent: Number(bump.percent), roundTo: Number(bump.roundTo) || 500 } });
                setBump(null);
                return r;
              }, `${catName}: narxlar yangilandi`)}>Qo‘llash</button>
            </div>
          )}
          {adding && cat !== 'all' && (
            <div className="row wrap" style={{ padding: '12px 20px', background: 'var(--bg)' }}>
              <label className="field grow">Nomi<input autoFocus value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} placeholder="Hydrolife 2 L" /></label>
              <label className="field" style={{ width: 150 }}>Narxi<input inputMode="numeric" value={adding.price} onChange={(e) => setAdding({ ...adding, price: e.target.value })} /></label>
              <button className="btn primary" style={{ alignSelf: 'end' }} disabled={!adding.name.trim() || !adding.price} onClick={() => run(async () => {
                await api('/menu/products', { method: 'POST', body: { name: adding.name.trim(), price: Number(adding.price.replace(/\D/g, '')), categoryId: cat } });
                setAdding(null);
              }, `${adding.name} qo‘shildi`)}>Qo‘shish</button>
            </div>
          )}
          <div className="row small muted" style={{ padding: '10px 20px', borderBottom: '1px solid var(--line-soft)' }}>
            <span className="grow">Mahsulot</span><span style={{ width: 140 }}>Narxi, so‘m</span><span style={{ width: 130 }}>Oxirgi o‘zgarish</span><span style={{ width: 70 }}>Sotuvda</span>
          </div>
          {list.map((p) => (
            <div key={p.id} className="row" style={{ padding: '0 20px', height: 52, borderBottom: '1px solid var(--line-soft)', background: sel === p.id ? 'var(--accent-soft)' : undefined }} onClick={() => setSel(p.id)}>
              <span className={`grow ${p.isActive ? '' : 'muted'}`} style={{ fontWeight: 500 }}>{p.name}</span>
              <input
                className="input num" style={{ width: 120, height: 38, textAlign: 'right', marginRight: 20 }} inputMode="numeric" aria-label={`${p.name} narxi`}
                value={drafts[p.id] ?? som(p.price)}
                onFocus={(e) => (setSel(p.id), e.target.select())}
                onChange={(e) => setDrafts({ ...drafts, [p.id]: e.target.value })}
                onBlur={() => savePrice(p)}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              />
              <span className="small muted" style={{ width: 130 }}>{dateTimeShort(p.updatedAt)}</span>
              <span style={{ width: 70 }}>
                <input type="checkbox" checked={p.isActive} aria-label={`${p.name} sotuvda`} style={{ width: 20, height: 20, accentColor: 'var(--accent)' }}
                  onChange={(e) => run(() => api(`/menu/products/${p.id}`, { method: 'PATCH', body: { isActive: e.target.checked } }), e.target.checked ? `${p.name} sotuvga qaytdi` : `${p.name} sotuvdan olindi`)} />
              </span>
            </div>
          ))}
        </section>

        <aside className="card col" style={{ width: 300, flexShrink: 0 }}>
          <div className="muted small">Narx tarixi</div>
          {!selected ? (
            <div className="muted">Mahsulotni tanlang</div>
          ) : (
            <>
              <h2 style={{ fontSize: 20 }}>{selected.name}</h2>
              <div>
                {(history.data ?? []).map((h, i) => (
                  <div key={h.id} className="row" style={{ padding: '12px 0', borderBottom: '1px solid var(--line-soft)' }}>
                    <span className="grow">
                      <span className="num" style={{ display: 'block', fontSize: 16, fontWeight: i === 0 ? 600 : 400 }}>{som(h.newPrice)}</span>
                      <span className="small muted">{dateTimeShort(h.changedAt)}{h.changedBy ? ` · ${h.changedBy}` : ''}</span>
                    </span>
                    {i === 0 && <span className="small accent">hozirgi</span>}
                  </div>
                ))}
              </div>
              <p className="small muted" style={{ margin: 0, lineHeight: 1.5 }}>Yangi narx faqat bundan keyingi buyurtmalarga qo‘llanadi. Yozib bo‘lingan qatorlar va ertalab kelishilgan ovqatlar eski narxda qoladi.</p>
            </>
          )}
        </aside>
      </div>
    </>
  );
}
