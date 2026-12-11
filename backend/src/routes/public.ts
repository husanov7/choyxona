import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { audit } from '../audit.js';
import { config } from '../config.js';
import { one, pool, query, tx } from '../db.js';
import { ah, badRequest, notFound } from '../errors.js';
import { emitStaff } from '../realtime.js';
import { assertRoomFree, availability, computeBill, normalizePhone, PhoneSchema, upsertCustomer } from '../services/bookings.js';
import { loadMenu } from './menu.js';

/** Mijoz sahifalari: ro'yxatdan o'tmasdan ishlaydi */
export const publicRouter = Router();

const writeLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });

publicRouter.get(
  '/menu',
  ah(async (_req, res) => {
    res.json(await loadMenu());
  }),
);

/** Bo'sh xonalar. Boshqa mijozlarning ismi ko'rsatilmaydi. */
publicRouter.get(
  '/availability',
  ah(async (req, res) => {
    const q = z.object({ startsAt: z.coerce.date(), guests: z.coerce.number().int().positive().max(200) }).parse(req.query);
    if (q.startsAt.getTime() < Date.now() - 15 * 60 * 1000) throw badRequest('O‘tgan vaqtni tanlab bo‘lmaydi');
    const rooms = await availability(pool, q.startsAt, q.guests, null);
    res.json(rooms.filter((r) => r.available).map((r) => ({ roomId: r.roomId, name: r.name, capacity: r.capacity, kind: r.kind })));
  }),
);

/** Saytdan bron so'rovi: holati "pending", administrator qo'ng'iroq qilib tasdiqlaydi */
publicRouter.post(
  '/bookings',
  writeLimiter,
  ah(async (req, res) => {
    const b = z
      .object({
        name: z.string().min(2).max(60),
        phone: PhoneSchema,
        startsAt: z.coerce.date(),
        guests: z.number().int().positive().max(200),
        roomId: z.number().int(),
        note: z.string().max(300).optional(),
      })
      .parse(req.body);
    if (b.startsAt.getTime() < Date.now()) throw badRequest('O‘tgan vaqtni tanlab bo‘lmaydi');
    const booking = await tx(async (db) => {
      const room = await assertRoomFree(db, b.roomId, b.startsAt, null, b.guests);
      // Bitta telefon raqamdan ko'p so'rov tashlab, xonalarni band qilib qo'yishning oldini olish
      const pend = await one(
        `SELECT COUNT(*)::int AS n FROM bookings b JOIN customers c ON c.id = b.customer_id
         WHERE c.phone = $1 AND b.status = 'pending' AND b.starts_at > now()`,
        [normalizePhone(b.phone)],
        db,
      );
      if (pend!.n >= 2) throw badRequest('Sizda tasdiq kutayotgan so‘rovlar bor. Administrator qo‘ng‘iroq qilishini kuting');
      const customerId = await upsertCustomer(db, b.name, b.phone);
      const row = await one(
        `INSERT INTO bookings (room_id, customer_id, starts_at, guests, note, status, source)
         VALUES ($1,$2,$3,$4,$5,'pending','online') RETURNING id, starts_at`,
        [b.roomId, customerId, b.startsAt, b.guests, b.note ?? null],
        db,
      );
      await audit(db, null, 'booking.online_request', 'booking', row.id, { room: room.name, customer: b.name, startsAt: b.startsAt, guests: b.guests });
      return { id: row.id, room: room.name, startsAt: row.starts_at };
    });
    emitStaff('booking:requested', booking);
    res.status(201).json({ ...booking, status: 'pending', message: 'So‘rovingiz qabul qilindi. Administrator qo‘ng‘iroq qilib tasdiqlaydi.' });
  }),
);

async function bookingByToken(token: string) {
  if (!z.string().uuid().safeParse(token).success) throw notFound('Hisob topilmadi');
  const b = await one(`SELECT id, status, public_token, closed_at FROM bookings WHERE public_token = $1`, [token]);
  if (!b) throw notFound('Hisob topilmadi');
  // Yopilgan hisob 24 soatdan keyin ko'rinmaydi — eski QR rasmi bilan birovning hisobini ko'rib bo'lmasin
  if (b.status === 'closed' && b.closed_at && Date.now() - new Date(b.closed_at).getTime() > 24 * 3600 * 1000) throw notFound('Hisob topilmadi');
  return b;
}

/** Stoldagi QR: mijoz o'z hisobini ko'radi (faqat ochiq o'tirish va yopilgan kuni) */
publicRouter.get(
  '/bill/:token',
  ah(async (req, res) => {
    const b = await bookingByToken(req.params.token);
    if (!['seated', 'closed'].includes(b.status)) throw notFound('Hisob hali ochilmagan');
    const bill = await computeBill(pool, b.id);
    res.json({
      room: bill.room,
      customer: bill.customer,
      status: bill.status,
      lines: bill.lines.map((l) => ({ name: l.name, qty: l.qty, unitPrice: l.unitPrice, sum: l.sum })),
      subtotal: bill.subtotal,
      serviceFee: bill.serviceFee,
      total: bill.total,
      paid: bill.paid,
      due: bill.due,
    });
  }),
);

publicRouter.post(
  '/bill/:token/call-waiter',
  writeLimiter,
  ah(async (req, res) => {
    const b = await bookingByToken(req.params.token);
    if (b.status !== 'seated') throw badRequest('O‘tirish yopilgan');
    const info = await one(`SELECT r.name FROM bookings b JOIN rooms r ON r.id = b.room_id WHERE b.id = $1`, [b.id]);
    emitStaff('waiter:called', { bookingId: b.id, room: info?.name, at: new Date().toISOString() });
    res.json({ ok: true });
  }),
);

/** Ichki: kunlik ochiq vaqt va manzil keyin sozlamaga chiqariladi */
publicRouter.get(
  '/info',
  ah(async (_req, res) => {
    const rooms = await query(`SELECT name, capacity, kind FROM rooms WHERE is_active ORDER BY sort, id`);
    res.json({ timezone: config.timezone, rooms });
  }),
);
