export const TZ = 'Asia/Tashkent';

export const som = (n: number) => Math.round(n).toLocaleString('ru-RU').replace(/ /g, ' ');
export const somFull = (n: number) => `${som(n)} so‘m`;

/** YYYY-MM-DD Toshkent vaqtida */
export function dateKey(d: Date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
}
export function addDays(key: string, n: number) {
  const d = new Date(`${key}T12:00:00+05:00`);
  d.setUTCDate(d.getUTCDate() + n);
  return dateKey(d);
}
/** O'zbekistonda yozgi vaqt yo'q — doim +05:00 */
export const toIso = (key: string, hhmm: string) => `${key}T${hhmm}:00+05:00`;

export function hhmm(iso: string | Date) {
  return new Intl.DateTimeFormat('ru-RU', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}
/** Kun ichidagi soat (masalan 19.5 = 19:30) */
export function hourOf(iso: string | Date) {
  const [h, m] = hhmm(iso).split(':').map(Number);
  return h + m / 60;
}

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const MON_SHORT = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];
const WEEKDAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
const WD_SHORT = ['Yak', 'Du', 'Se', 'Chor', 'Pay', 'Ju', 'Shan'];

function parts(key: string) {
  const d = new Date(`${key}T12:00:00+05:00`);
  return { day: Number(key.slice(8)), month: Number(key.slice(5, 7)) - 1, wd: d.getUTCDay() };
}

export function dayLabel(key: string) {
  const today = dateKey();
  const p = parts(key);
  const base = `${p.day}-${MONTHS[p.month]}`;
  if (key === today) return `Bugun, ${base}`;
  if (key === addDays(today, 1)) return `Ertaga, ${base}`;
  if (key === addDays(today, -1)) return `Kecha, ${base}`;
  return `${base}, ${WEEKDAYS[p.wd]}`;
}
export function dayShort(key: string) {
  const today = dateKey();
  const p = parts(key);
  if (key === today) return { top: 'Bugun', day: p.day };
  if (key === addDays(today, 1)) return { top: 'Ertaga', day: p.day };
  return { top: WD_SHORT[p.wd], day: p.day };
}
export function dateTimeShort(iso: string) {
  const key = dateKey(new Date(iso));
  const p = parts(key);
  const prefix = key === dateKey() ? 'Bugun' : `${p.day}-${MON_SHORT[p.month]}`;
  return `${prefix}, ${hhmm(iso)}`;
}

export const METHOD: Record<string, string> = { cash: 'Naqd', card: 'Karta', click_payme: 'Click / Payme' };
export const ROLE: Record<string, string> = { owner: 'Egasi', admin: 'Administrator', waiter: 'Ofitsiant' };

export interface LedgerItem {
  id: number;
  productId: number;
  name: string;
  unitPrice: number;
  qty: number;
  kind: 'agreed' | 'extra';
  createdAt: string;
  createdById: number | null;
  createdBy: string | null;
  deletedAt: string | null;
  deletedBy: string | null;
  deleteReason: string | null;
}
export interface LedgerGroup extends LedgerItem {
  ids: number[];
}

/**
 * Ketma-ket bosilgan bir xil mahsulotni bitta qatorga yig'ish ("Hydrolife 1 L × 3").
 * Bazada har bosish alohida qator — "Bekor qilish" oxirgisini o'chiradi.
 */
export function groupExtras(items: LedgerItem[]): LedgerGroup[] {
  const out: LedgerGroup[] = [];
  for (const it of items) {
    const last = out[out.length - 1];
    const close = last && new Date(it.createdAt).getTime() - new Date(last.createdAt).getTime() < 3 * 60000;
    if (last && close && !it.deletedAt && !last.deletedAt && last.productId === it.productId && last.unitPrice === it.unitPrice && last.createdById === it.createdById) {
      last.qty += it.qty;
      last.ids.push(it.id);
    } else {
      out.push({ ...it, ids: [it.id] });
    }
  }
  return out;
}
