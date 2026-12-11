import { useRef } from 'react';
import { api, uuid } from '../api';
import type { Product } from './MenuPicker';
import { useToast } from './ui';

/**
 * Daftarga qo'shish + tushunarli xabar.
 * Bir xil mahsulot ketma-ket bosilsa, xabar bitta: "Hydrolife 1 L × 3 qo'shildi".
 * "Bekor qilish" — oxirgi bosishni qaytaradi.
 */
export function useAddFeedback(bookingId: number, roomName: string, reload: () => void, onError: (m: string) => void) {
  const toast = useToast();
  const last = useRef<{ productId: number; name: string; ids: number[]; at: number } | null>(null);

  const show = () => {
    const l = last.current;
    if (!l || l.ids.length === 0) return;
    toast({
      kind: 'ok',
      text: `${l.name} × ${l.ids.length} qo‘shildi`,
      sub: `${roomName} daftariga yozildi`,
      action: { label: 'Bekor qilish', run: undo },
    });
  };

  const undo = async () => {
    const l = last.current;
    const id = l?.ids[l.ids.length - 1];
    if (!l || !id) return;
    try {
      await api(`/bookings/${bookingId}/items/${id}`, { method: 'DELETE', body: { reason: 'xato bosildi' } });
      l.ids.pop();
      reload();
      if (l.ids.length) show();
      else toast({ kind: 'info', text: `${l.name} bekor qilindi`, sub: `${roomName} daftaridan olib tashlandi` });
    } catch (e: any) {
      toast({ kind: 'error', text: 'Bekor qilib bo‘lmadi', sub: e.message });
    }
  };

  return async (p: Product) => {
    const clientKey = uuid();
    const send = () => api(`/bookings/${bookingId}/items`, { method: 'POST', body: { productId: p.id, qty: 1, clientKey } });
    try {
      // Internet uzilsa bir marta qayta urinadi — clientKey tufayli ikki marta yozilmaydi
      const it = await send().catch((e) => (e.status === 0 ? new Promise((r) => setTimeout(r, 800)).then(send) : Promise.reject(e)));
      const l = last.current;
      if (l && l.productId === p.id && Date.now() - l.at < 10000) {
        l.ids.push(it.id);
        l.at = Date.now();
      } else {
        last.current = { productId: p.id, name: p.name, ids: [it.id], at: Date.now() };
      }
      reload();
      show();
    } catch (e: any) {
      onError(e.message);
      toast({ kind: 'error', text: `${p.name} yozilmadi`, sub: e.message });
    }
  };
}
