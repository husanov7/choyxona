import { CalendarX, ChevronRight, Download, Trash2, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import { useAuth } from '../../auth';
import { DateSwitch, ErrorNote } from '../../components/ui';
import { dateKey, METHOD, som, somFull } from '../../format';
import { useLoad } from '../../hooks';

function downloadCsv(name: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function Report() {
  const { user } = useAuth();
  const [date, setDate] = useState(dateKey());
  const r = useLoad(() => api('/reports/daily', { query: { date } }), [date]);
  const d = r.data;

  const exportCsv = () =>
    d &&
    downloadCsv(`hisobot-${date}.csv`, [
      ['Kunlik hisobot', date],
      ['Tushum', d.revenue], ['O‘tirishlar', d.sessions], ['Mehmonlar', d.guests], ['O‘rtacha hisob', d.averageBill],
      [],
      ['To‘lov turi', 'Summa'], ...d.byMethod.map((m: any) => [METHOD[m.method], m.amount]),
      [],
      ['Xona', 'O‘tirish', 'Tushum'], ...d.byRoom.map((x: any) => [x.roomName, x.sessions, x.revenue]),
      [],
      ['Mahsulot', 'Soni', 'Summa'], ...d.topProducts.map((x: any) => [x.name, x.qty, x.sum]),
    ]);

  return (
    <>
      <header className="page-head">
        <h1>Kunlik hisobot</h1>
        {user?.role === 'owner' ? <DateSwitch value={date} onChange={setDate} /> : <span className="muted">Bugun</span>}
        <span className="grow" />
        <button className="btn" onClick={exportCsv} disabled={!d}><Download size={17} aria-hidden />Excel’ga yuklash</button>
      </header>
      <ErrorNote error={r.error} />
      {d && (
        <>
          <section className="grid4">
            <div className="card stat"><div className="label">Tushum</div><div className="value num">{som(d.revenue)}</div><div className="muted small">so‘m</div></div>
            <div className="card stat"><div className="label">O‘tirishlar</div><div className="value num">{d.sessions}</div><div className="muted small">{d.guests} mehmon</div></div>
            <div className="card stat"><div className="label">O‘rtacha hisob</div><div className="value num">{som(d.averageBill)}</div><div className="muted small">bitta o‘tirish</div></div>
            <div className="card stat">
              <div className="label">To‘lov turlari</div>
              <div className="col" style={{ gap: 3, marginTop: 6, fontSize: 14 }}>
                {d.byMethod.length === 0 && <span className="muted">—</span>}
                {d.byMethod.map((m: any) => (
                  <div key={m.method} className="row"><span className="grow">{METHOD[m.method]}</span><span className="b num">{som(m.amount)}</span></div>
                ))}
              </div>
            </div>
          </section>
          <div className="split">
            <section className="card grow">
              <h2>Xonalar bo‘yicha</h2>
              <table className="t">
                <thead><tr><th>Xona</th><th className="r">O‘tirish</th><th className="r">Tushum</th></tr></thead>
                <tbody>
                  {d.byRoom.map((x: any) => <tr key={x.roomId}><td style={{ fontWeight: 500 }}>{x.roomName}</td><td className="r">{x.sessions}</td><td className="r num">{som(x.revenue)}</td></tr>)}
                  {d.byRoom.length === 0 && <tr><td colSpan={3} className="muted">Bu kunda yopilgan hisob yo‘q</td></tr>}
                </tbody>
              </table>
            </section>
            <section className="card grow">
              <h2>Eng ko‘p sotilgan</h2>
              <table className="t">
                <thead><tr><th>Mahsulot</th><th className="r">Soni</th><th className="r">Summa</th></tr></thead>
                <tbody>
                  {d.topProducts.map((x: any) => <tr key={x.name}><td style={{ fontWeight: 500 }}>{x.name}</td><td className="r">{x.qty}</td><td className="r num">{som(x.sum)}</td></tr>)}
                  {d.topProducts.length === 0 && <tr><td colSpan={3} className="muted">—</td></tr>}
                </tbody>
              </table>
            </section>
            <section className="card col" style={{ width: 280, flexShrink: 0 }}>
              <h2>Diqqat qiling</h2>
              <div className="row small" style={{ alignItems: 'flex-start' }}><Trash2 size={18} className="warn" aria-hidden />{d.attention.deletedItems.count} ta qator o‘chirilgan, jami {somFull(d.attention.deletedItems.sum)}</div>
              <div className="row small"><TrendingUp size={18} className="warn" aria-hidden />{d.attention.priceChanges} ta narx o‘zgardi</div>
              <div className="row small"><CalendarX size={18} className="warn" aria-hidden />{d.attention.cancelledBookings} ta bron bekor qilindi</div>
              <Link to={`/admin/tarix?date=${date}`} className="btn" style={{ marginTop: 'auto' }}>Tarixda ko‘rish<ChevronRight size={16} aria-hidden /></Link>
            </section>
          </div>
        </>
      )}
    </>
  );
}
