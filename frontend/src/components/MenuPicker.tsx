import { Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { api } from '../api';
import { som } from '../format';
import { useLoad } from '../hooks';

export interface Product {
  id: number;
  name: string;
  price: number;
  categoryId: number;
  category: string;
}
interface Category {
  id: number;
  name: string;
  products: Product[];
}

/** Yangi bazada hali statistika bo'lmaganda ko'rsatiladigan tez tugmalar */
const DEFAULT_FAVS = ['Hydrolife 1 L', 'Obi non', 'Ko‘k choy (choynak)', 'Coca-Cola 1 L', 'Achchiq-chuchuk', 'Shashlik qo‘y go‘shti'];

export function useMenu() {
  return useLoad(() => api<Category[]>('/menu'), []);
}

const short = (n: string) => n.replace(' (choynak)', '').replace(/^Shashlik (.+) go‘shti$/, 'Shashlik ($1)');

export function MenuPicker({ onAdd, compact = false }: { onAdd: (p: Product) => void; compact?: boolean }) {
  const menu = useMenu();
  const favs = useLoad(() => api<{ id: number }[]>('/menu/favorites', { query: { limit: 6 } }), []);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<number | 'all'>('all');

  const all = useMemo(() => (menu.data ?? []).flatMap((c) => c.products), [menu.data]);
  const favorites = useMemo(() => {
    const ids = (favs.data ?? []).map((f) => f.id);
    const fromStats = ids.map((id) => all.find((p) => p.id === id)).filter(Boolean) as Product[];
    const fill = DEFAULT_FAVS.map((n) => all.find((p) => p.name === n)).filter((p): p is Product => !!p && !ids.includes(p.id));
    return [...fromStats, ...fill].slice(0, 6);
  }, [favs.data, all]);

  const needle = q.trim().toLowerCase();
  const list = needle ? all.filter((p) => p.name.toLowerCase().includes(needle)) : cat === 'all' ? all : all.filter((p) => p.categoryId === cat);

  return (
    <div className={`picker ${compact ? 'compact' : ''}`}>
      <div className="picker-top">
        <label className="search">
          <Search size={18} aria-hidden />
          <input type="search" placeholder="Qidirish: hydro, kola, patir…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Menyudan qidirish" />
        </label>
        {!needle && favorites.length > 0 && (
          <div>
            {!compact && <div className="tiny muted">Eng ko‘p qo‘shiladiganlar</div>}
            <div className="chips">
              {favorites.map((p) => (
                <button key={p.id} type="button" className="chip" onClick={() => onAdd(p)}>
                  <Plus size={14} className="accent" aria-hidden />
                  {short(p.name)}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {!needle && (
        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={cat === 'all'} className={cat === 'all' ? 'on' : ''} onClick={() => setCat('all')}>
            Hammasi
          </button>
          {(menu.data ?? []).map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} className={cat === c.id ? 'on' : ''} onClick={() => setCat(c.id)}>
              {c.name}
            </button>
          ))}
        </div>
      )}
      <div className="picker-list">
        {list.map((p) => (
          <button key={p.id} type="button" className="picker-row" onClick={() => onAdd(p)}>
            <span className="grow">{p.name}</span>
            <span className="muted">{som(p.price)}</span>
            <span className="plus" aria-hidden>
              <Plus size={16} />
            </span>
          </button>
        ))}
        {menu.data && list.length === 0 && <div className="empty">Topilmadi. Boshqacha yozib ko‘ring.</div>}
      </div>
    </div>
  );
}
