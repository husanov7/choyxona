import { AlarmClock, Check, Phone, X } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { dateKey, hhmm } from '../format';
import { useLoad, useNow, useSocketEvent } from '../hooks';
import { useToast } from './ui';

/** Bron vaqtidan necha daqiqa o'tgach so'raladi va "Kechikyapti" necha daqiqaga qoldiradi */
const AFTER_MIN = 10;
const SNOOZE_MIN = 15;
const KEY = 'choyxona.snooze';

function readSnooze(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
}

/**
 * Vaqti o'tgan, lekin "Mijozlar keldi" bosilmagan bronlar uchun so'rov.
 * Javob berilmaguncha xona band ko'rinib turadi — kelmagan mijoz xonani egallab qolmasin.
 */
export function OverdueReminders() {
  const nav = useNavigate();
  const toast = useToast();
  const now = useNow(30000);
  const today = dateKey(now);
  const list = useLoad(() => api<any[]>('/bookings', { query: { date: today } }), [today]);
  const [snooze, setSnooze] = useState(readSnooze);
  const [busy, setBusy] = useState<number | null>(null);
  useSocketEvent('board:changed', () => list.reload());

  const overdue = (list.data ?? []).filter(
    (b) => (b.status === 'confirmed' || b.status === 'pending') && new Date(b.startsAt).getTime() + AFTER_MIN * 60000 < now.getTime() && (snooze[b.id] ?? 0) < now.getTime(),
  );
  if (!overdue.length) return null;

  const later = (id: number) => {
    const next = { ...snooze, [id]: Date.now() + SNOOZE_MIN * 60000 };
    setSnooze(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* xotira yo'q — faqat shu sahifada eslab qoladi */
    }
  };
  const act = async (id: number, fn: () => Promise<unknown>, ok: string, after?: () => void) => {
    setBusy(id);
    try {
      await fn();
      toast({ kind: 'ok', text: ok });
      list.reload();
      after?.();
    } catch (e: any) {
      toast({ kind: 'error', text: e.message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="col overdue-wrap" style={{ gap: 8 }}>
      {overdue.map((b) => {
        const late = Math.round((now.getTime() - new Date(b.startsAt).getTime()) / 60000);
        return (
          <div key={b.id} className="overdue" role="alert">
            <AlarmClock size={22} className="warn" aria-hidden />
            <div className="grow">
              <div className="b">Mijoz keldimi? {b.roomName} · {b.customerName} · {b.guests} kishi</div>
              <div className="small muted">Bron {hhmm(b.startsAt)} ga edi — {late} daqiqa o‘tdi. Javob bermaguncha xona band turadi.</div>
            </div>
            <a className="icon-btn" href={`tel:${b.customerPhone}`} aria-label={`${b.customerName}ga qo‘ng‘iroq qilish`}><Phone size={17} /></a>
            <button className="btn primary" disabled={busy === b.id} onClick={() => act(b.id, () => api(`/bookings/${b.id}/seat`, { method: 'POST' }), `${b.roomName}: daftar ochildi`, () => nav(`/admin/daftar/${b.id}`))}>
              <Check size={17} aria-hidden />Keldi
            </button>
            <button className="btn" disabled={busy === b.id} onClick={() => later(b.id)}>Kechikyapti</button>
            <button className="btn danger" disabled={busy === b.id} onClick={() => act(b.id, () => api(`/bookings/${b.id}/cancel`, { method: 'POST', body: { reason: 'Mijoz kelmadi' } }), `${b.roomName} bo‘shatildi`)}>
              <X size={17} aria-hidden />Kelmadi
            </button>
          </div>
        );
      })}
    </div>
  );
}
