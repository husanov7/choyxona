import { z } from 'zod';
import { type Db, one, query } from '../db.js';
import { conflict, notFound, badRequest } from '../errors.js';

export async function getSetting<T = number>(key: string, db?: Db): Promise<T> {
  const row = await one<{ value: T }>('SELECT value FROM settings WHERE key = $1', [key], db);
  if (!row) throw new Error(`Sozlama yo‘q: ${key}`);
  return row.value;
}

/**
 * Bandlik qoidasi.
 * Har bir faol bron (pending/confirmed/seated) xonani [boshlanish, tugash) oralig'ida band qiladi:
 *   tugash = boshlanish + (taxminiy davomiylik yoki sozlamadagi blok vaqti).
 * Mijozlar o'tirgan (seated) bo'lsa, xona hech bo'lmaganda "hozir + 30 daqiqa"gacha band —
 * qachon turishi noma'lum, shuning uchun tizim xonani o'zi bo'sh deb ko'rsatmaydi.
 */
const BUSY_END_SQL = `
  CASE WHEN b.status = 'seated'
    THEN GREATEST(b.starts_at + make_interval(mins => COALESCE(b.est_minutes, $BLOCK)), now() + interval '30 minutes')
    ELSE b.starts_at + make_interval(mins => COALESCE(b.est_minutes, $BLOCK))
  END`;

export interface Clash {
  bookingId: number;
  startsAt: string;
  busyUntil: string;
  status: string;
  customerName: string;
  guests: number;
}

export async function findClashes(
  db: Db,
  roomId: number,
  startsAt: Date,
  minutes: number | null,
  excludeBookingId: number | null = null,
): Promise<Clash[]> {
  const block = await getSetting<number>('block_minutes', db);
  const dur = minutes ?? block;
  const sql = `
    SELECT b.id AS "bookingId", b.starts_at AS "startsAt", ${BUSY_END_SQL.replaceAll('$BLOCK', '$4')} AS "busyUntil",
           b.status, c.name AS "customerName", b.guests
    FROM bookings b JOIN customers c ON c.id = b.customer_id
    WHERE b.room_id = $1
      AND b.status IN ('pending', 'confirmed', 'seated')
      AND ($5::int IS NULL OR b.id <> $5)
      AND b.starts_at < $2::timestamptz + make_interval(mins => $3)
      AND ${BUSY_END_SQL.replaceAll('$BLOCK', '$4')} > $2::timestamptz
    ORDER BY b.starts_at`;
  return query<Clash>(sql, [roomId, startsAt, dur, block, excludeBookingId], db);
}

export interface RoomAvailability {
  roomId: number;
  name: string;
  capacity: number;
  kind: string;
  available: boolean;
  reason: null | 'too_small' | 'busy';
  clashes: Clash[];
}

export async function availability(db: Db, startsAt: Date, guests: number, minutes: number | null, excludeBookingId: number | null = null) {
  const rooms = await query('SELECT id, name, capacity, kind FROM rooms WHERE is_active ORDER BY sort, id', [], db);
  const out: RoomAvailability[] = [];
  for (const r of rooms) {
    const clashes = await findClashes(db, r.id, startsAt, minutes, excludeBookingId);
    const tooSmall = r.capacity < guests;
    out.push({
      roomId: r.id,
      name: r.name,
      capacity: r.capacity,
      kind: r.kind,
      available: !tooSmall && clashes.length === 0,
      reason: tooSmall ? 'too_small' : clashes.length ? 'busy' : null,
      clashes,
    });
  }
  // Avval mos xonalar, ular ichida sig'imi odam soniga eng yaqini birinchi
  out.sort((a, b) => Number(b.available) - Number(a.available) || a.capacity - b.capacity);
  return out;
}

/**
 * Xonani band qilishdan oldin tekshirish. Xona qatori FOR UPDATE bilan qulflanadi:
 * ikki admin bir vaqtda bitta xonani bron qilsa, ikkinchisi birinchisi tugashini kutadi
 * va to'qnashuvni ko'radi — bir xona ikki marta berilmaydi.
 */
export async function assertRoomFree(
  db: Db,
  roomId: number,
  startsAt: Date,
  minutes: number | null,
  guests: number,
  excludeBookingId: number | null = null,
) {
  const room = await one('SELECT id, name, capacity, is_active FROM rooms WHERE id = $1 FOR UPDATE', [roomId], db);
  if (!room || !room.is_active) throw notFound('Xona topilmadi');
  if (room.capacity < guests) throw badRequest(`${room.name} ${room.capacity} kishigacha sig‘adi`);
  const clashes = await findClashes(db, roomId, startsAt, minutes, excludeBookingId);
  if (clashes.length) throw conflict(`${room.name} bu vaqtda band`, { clashes });
  return room;
}

export async function getBooking(db: Db, id: number, lock = false) {
  const b = await one(
    `SELECT b.*, r.name AS room_name, c.name AS customer_name, c.phone AS customer_phone
     FROM bookings b JOIN rooms r ON r.id = b.room_id JOIN customers c ON c.id = b.customer_id
     WHERE b.id = $1 ${lock ? 'FOR UPDATE OF b' : ''}`,
    [id],
    db,
  );
  if (!b) throw notFound('Bron topilmadi');
  return b;
}

export async function upsertCustomer(db: Db, name: string, phone: string) {
  const c = await one(
    `INSERT INTO customers (name, phone) VALUES ($1, $2)
     ON CONFLICT (phone) DO UPDATE SET name = EXCLUDED.name
     RETURNING id`,
    [name.trim(), normalizePhone(phone)],
    db,
  );
  return c!.id as number;
}

export function normalizePhone(p: string) {
  const digits = p.replace(/\D/g, '');
  if (digits.length === 9) return '+998' + digits;
  return '+' + digits;
}

export interface BillLine {
  name: string;
  unitPrice: number;
  agreedQty: number;
  extraQty: number;
  qty: number;
  sum: number;
}

/** Hisob: kelishilgan va qo'shimchalar birlashtiriladi, o'chirilganlar hisobga kirmaydi */
export async function computeBill(db: Db, bookingId: number) {
  const b = await getBooking(db, bookingId);
  const lines = await query<BillLine>(
    `SELECT name, unit_price AS "unitPrice",
            SUM(qty) FILTER (WHERE kind = 'agreed')::int AS "agreedQty",
            SUM(qty) FILTER (WHERE kind = 'extra')::int AS "extraQty",
            SUM(qty)::int AS qty,
            SUM(qty * unit_price)::int AS sum
     FROM order_items
     WHERE booking_id = $1 AND deleted_at IS NULL
     GROUP BY name, unit_price
     ORDER BY MIN(created_at)`,
    [bookingId],
    db,
  );
  for (const l of lines) {
    l.agreedQty ??= 0;
    l.extraQty ??= 0;
  }
  const subtotal = lines.reduce((s, l) => s + l.sum, 0);
  const feePercent = await getSetting<number>('service_fee_percent', db);
  const serviceFee = Math.round((subtotal * feePercent) / 100);
  const total = subtotal + serviceFee;
  const payments = await query(
    `SELECT id, amount, method, kind, created_at AS "createdAt" FROM payments WHERE booking_id = $1 ORDER BY created_at`,
    [bookingId],
    db,
  );
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  return {
    bookingId,
    room: b.room_name,
    customer: b.customer_name,
    status: b.status,
    lines,
    subtotal,
    serviceFeePercent: feePercent,
    serviceFee,
    total,
    deposit: b.deposit,
    payments,
    paid,
    due: Math.max(total - paid, 0),
  };
}

/** O'zbekiston telefon raqami: 90 123 45 67 yoki +998 90 123 45 67 */
export const PhoneSchema = z
  .string()
  .max(30)
  .refine((v) => {
    const d = v.replace(/\D/g, '');
    return d.length === 9 || (d.length === 12 && d.startsWith('998'));
  }, 'raqam to‘liq emas. Namuna: +998 90 123 45 67');

/** O'tgan vaqtga bron qilmaslik (10 daqiqa bo'shliq bilan) */
export function assertNotPast(d: Date) {
  if (d.getTime() < Date.now() - 10 * 60 * 1000) throw badRequest('O‘tgan vaqtga bron qilib bo‘lmaydi. Sana va soatni tekshiring');
}
