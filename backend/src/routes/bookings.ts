import { Router } from 'express';
import { z } from 'zod';
import { audit } from '../audit.js';
import { MANAGERS, requireRole, STAFF } from '../auth.js';
import { config } from '../config.js';
import { one, pool, query, tx } from '../db.js';
import { ah, badRequest, conflict, forbidden, notFound } from '../errors.js';
import { emitBooking, emitStaff } from '../realtime.js';
import { assertNotPast, assertRoomFree, computeBill, getBooking, getSetting, PhoneSchema, upsertCustomer } from '../services/bookings.js';

export const bookingsRouter = Router();

const OPEN = ['pending', 'confirmed', 'seated'];
const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Method = z.enum(['cash', 'card', 'click_payme']);

const listCols = `b.id, b.room_id AS "roomId", r.name AS "roomName", b.starts_at AS "startsAt", b.est_minutes AS "estMinutes",
  b.guests, b.status, b.source, b.deposit, b.note, b.food_agreed_at AS "foodAgreedAt", b.seated_at AS "seatedAt",
  b.closed_at AS "closedAt", c.name AS "customerName", c.phone AS "customerPhone"`;

function shape(b: any) {
  return {
    id: b.id,
    roomId: b.room_id,
    roomName: b.room_name,
    customerName: b.customer_name,
    customerPhone: b.customer_phone,
    startsAt: b.starts_at,
    estMinutes: b.est_minutes,
    guests: b.guests,
    deposit: b.deposit,
    note: b.note,
    status: b.status,
    source: b.source,
    foodAgreedAt: b.food_agreed_at,
    seatedAt: b.seated_at,
    closedAt: b.closed_at,
    publicToken: b.public_token,
  };
}

async function itemsOf(bookingId: number) {
  return query(
    `SELECT oi.id, oi.product_id AS "productId", oi.name, oi.unit_price AS "unitPrice", oi.qty, oi.kind,
            oi.created_at AS "createdAt", u.id AS "createdById", u.name AS "createdBy",
            oi.deleted_at AS "deletedAt", du.name AS "deletedBy", oi.delete_reason AS "deleteReason"
     FROM order_items oi LEFT JOIN users u ON u.id = oi.created_by LEFT JOIN users du ON du.id = oi.deleted_by
     WHERE oi.booking_id = $1 ORDER BY oi.kind, oi.created_at, oi.id`,
    [bookingId],
  );
}

/** Kun bo'yicha bronlar ro'yxati */
bookingsRouter.get(
  '/',
  requireRole(...MANAGERS),
  ah(async (req, res) => {
    const q = z.object({ date: DateStr, status: z.string().optional() }).parse(req.query);
    res.json(
      await query(
        `SELECT ${listCols} FROM bookings b JOIN rooms r ON r.id = b.room_id JOIN customers c ON c.id = b.customer_id
         WHERE (b.starts_at AT TIME ZONE $2)::date = $1::date AND ($3::text IS NULL OR b.status = $3)
         ORDER BY b.starts_at`,
        [q.date, config.timezone, q.status ?? null],
      ),
    );
  }),
);

/** Ertalabki qo'ng'iroqlar ro'yxati: shu kungi bronlar va ovqat kelishilganmi */
bookingsRouter.get(
  '/calls',
  requireRole(...MANAGERS),
  ah(async (req, res) => {
    const { date } = z.object({ date: DateStr }).parse(req.query);
    res.json(
      await query(
        `SELECT ${listCols},
           (SELECT COALESCE(SUM(qty * unit_price), 0)::int FROM order_items oi
             WHERE oi.booking_id = b.id AND oi.kind = 'agreed' AND oi.deleted_at IS NULL) AS "agreedTotal"
         FROM bookings b JOIN rooms r ON r.id = b.room_id JOIN customers c ON c.id = b.customer_id
         WHERE (b.starts_at AT TIME ZONE $2)::date = $1::date AND b.status IN ('pending','confirmed','seated')
         ORDER BY (b.food_agreed_at IS NOT NULL), b.starts_at`,
        [date, config.timezone],
      ),
    );
  }),
);

/** Hozir o'tirgan xonalar — ofitsiant telefonidagi xona tanlash uchun */
bookingsRouter.get(
  '/active',
  requireRole(...STAFF),
  ah(async (_req, res) => {
    res.json(
      await query(
        `SELECT ${listCols} FROM bookings b JOIN rooms r ON r.id = b.room_id JOIN customers c ON c.id = b.customer_id
         WHERE b.status = 'seated' ORDER BY r.sort, r.id`,
      ),
    );
  }),
);

const CreateBooking = z.object({
  roomId: z.number().int(),
  customerName: z.string().trim().min(2, 'kamida 2 harf').max(80),
  customerPhone: PhoneSchema,
  startsAt: z.coerce.date().optional(),
  estMinutes: z.number().int().positive().nullable().optional(),
  guests: z.number().int().positive(),
  deposit: z.number().int().min(0).default(0),
  depositMethod: Method.default('cash'),
  note: z.string().max(500).optional(),
  /** Mijoz bronsiz kelib, hozir o'tiradi */
  seatNow: z.boolean().default(false),
});

bookingsRouter.post(
  '/',
  requireRole(...MANAGERS),
  ah(async (req, res) => {
    const b = CreateBooking.parse(req.body);
    const startsAt = b.seatNow ? new Date() : b.startsAt;
    if (!startsAt) throw badRequest('Vaqtni kiriting');
    if (!b.seatNow) assertNotPast(startsAt);
    const booking = await tx(async (db) => {
      await assertRoomFree(db, b.roomId, startsAt, b.estMinutes ?? null, b.guests);
      const customerId = await upsertCustomer(db, b.customerName, b.customerPhone);
      const row = await one(
        `INSERT INTO bookings (room_id, customer_id, starts_at, est_minutes, guests, deposit, note, status, source, seated_at, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [
          b.roomId, customerId, startsAt, b.estMinutes ?? null, b.guests, b.deposit, b.note ?? null,
          b.seatNow ? 'seated' : 'confirmed', b.seatNow ? 'walk_in' : 'admin', b.seatNow ? startsAt : null, req.user!.id,
        ],
        db,
      );
      if (b.deposit > 0) {
        await query(`INSERT INTO payments (booking_id, amount, method, kind, created_by) VALUES ($1,$2,$3,'deposit',$4)`, [row.id, b.deposit, b.depositMethod, req.user!.id], db);
      }
      const full = await getBooking(db, row.id);
      await audit(db, req.user!.id, b.seatNow ? 'booking.walk_in' : 'booking.create', 'booking', row.id, {
        room: full.room_name, customer: full.customer_name, startsAt, guests: b.guests, deposit: b.deposit,
      });
      return full;
    });
    emitStaff('board:changed', { bookingId: booking.id });
    res.status(201).json(shape(booking));
  }),
);

bookingsRouter.get(
  '/:id',
  requireRole(...STAFF),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const b = await getBooking(pool, id);
    res.json({ ...shape(b), items: await itemsOf(id) });
  }),
);

/** Bronni o'zgartirish: vaqt, xona, odam soni, izoh. Bandlik qayta tekshiriladi. */
bookingsRouter.patch(
  '/:id',
  requireRole(...MANAGERS),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const p = z
      .object({
        roomId: z.number().int(),
        startsAt: z.coerce.date(),
        estMinutes: z.number().int().positive().nullable(),
        guests: z.number().int().positive(),
        note: z.string().max(500).nullable(),
      })
      .partial()
      .parse(req.body);
    const booking = await tx(async (db) => {
      const cur = await getBooking(db, id, true);
      if (!OPEN.includes(cur.status)) throw conflict('Yopilgan yoki bekor qilingan bronni o‘zgartirib bo‘lmaydi');
      if (p.startsAt && cur.status !== 'seated') assertNotPast(p.startsAt);
      const next = {
        roomId: p.roomId ?? cur.room_id,
        startsAt: p.startsAt ?? cur.starts_at,
        estMinutes: p.estMinutes === undefined ? cur.est_minutes : p.estMinutes,
        guests: p.guests ?? cur.guests,
        note: p.note === undefined ? cur.note : p.note,
      };
      if (p.roomId !== undefined || p.startsAt !== undefined || p.estMinutes !== undefined || p.guests !== undefined) {
        await assertRoomFree(db, next.roomId, new Date(next.startsAt), next.estMinutes, next.guests, id);
      }
      await query(`UPDATE bookings SET room_id=$2, starts_at=$3, est_minutes=$4, guests=$5, note=$6 WHERE id=$1`, [
        id, next.roomId, next.startsAt, next.estMinutes, next.guests, next.note,
      ], db);
      const after = await getBooking(db, id);
      await audit(db, req.user!.id, 'booking.update', 'booking', id, {
        room: after.room_name,
        customer: after.customer_name,
        before: { room: cur.room_name, startsAt: cur.starts_at, guests: cur.guests, estMinutes: cur.est_minutes },
        after: { room: after.room_name, startsAt: after.starts_at, guests: after.guests, estMinutes: after.est_minutes },
      });
      return after;
    });
    emitStaff('board:changed', { bookingId: id });
    emitBooking(booking, 'booking:changed');
    res.json(shape(booking));
  }),
);

/** Saytdan kelgan so'rovni tasdiqlash */
bookingsRouter.post(
  '/:id/confirm',
  requireRole(...MANAGERS),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const booking = await tx(async (db) => {
      const b = await getBooking(db, id, true);
      if (b.status !== 'pending') throw conflict('Bu bron tasdiq kutmayapti');
      await query(`UPDATE bookings SET status = 'confirmed' WHERE id = $1`, [id], db);
      await audit(db, req.user!.id, 'booking.confirm', 'booking', id, { room: b.room_name, customer: b.customer_name });
      return getBooking(db, id);
    });
    emitStaff('board:changed', { bookingId: id });
    res.json(shape(booking));
  }),
);

bookingsRouter.post(
  '/:id/cancel',
  requireRole(...MANAGERS),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const { reason } = z.object({ reason: z.string().min(2) }).parse(req.body);
    const booking = await tx(async (db) => {
      const b = await getBooking(db, id, true);
      if (b.status === 'seated') throw conflict('Mijozlar o‘tiribdi — avval hisobni yoping');
      if (!['pending', 'confirmed'].includes(b.status)) throw conflict('Bu bronni bekor qilib bo‘lmaydi');
      await query(`UPDATE bookings SET status = 'cancelled', cancel_reason = $2 WHERE id = $1`, [id, reason], db);
      await audit(db, req.user!.id, 'booking.cancel', 'booking', id, { room: b.room_name, customer: b.customer_name, reason });
      return getBooking(db, id);
    });
    emitStaff('board:changed', { bookingId: id });
    res.json(shape(booking));
  }),
);

/** Mijozlar keldi — xona daftari ochiladi */
bookingsRouter.post(
  '/:id/seat',
  requireRole(...STAFF),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const booking = await tx(async (db) => {
      const b = await getBooking(db, id, true);
      if (!['pending', 'confirmed'].includes(b.status)) throw conflict('Bu bron uchun o‘tirishni ochib bo‘lmaydi');
      const other = await one(`SELECT id FROM bookings WHERE room_id = $1 AND status = 'seated' AND id <> $2`, [b.room_id, id], db);
      if (other) throw conflict(`${b.room_name}da hali boshqa mijozlar o‘tiribdi`);
      await query(`UPDATE bookings SET status = 'seated', seated_at = now() WHERE id = $1`, [id], db);
      await audit(db, req.user!.id, 'booking.seat', 'booking', id, { room: b.room_name, customer: b.customer_name, guests: b.guests });
      return getBooking(db, id);
    });
    emitStaff('board:changed', { bookingId: id });
    res.json(shape(booking));
  }),
);

/**
 * Ertalab telefonda kelishilgan ovqatlar. Ro'yxat to'liq almashtiriladi.
 * Narx: mahsulot birinchi marta kelishilgan paytdagi narx saqlanadi —
 * kunduzi menyu narxi oshsa ham, mijozga aytilgan summa o'zgarmaydi.
 */
bookingsRouter.put(
  '/:id/agreed-items',
  requireRole(...MANAGERS),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const { items } = z
      .object({ items: z.array(z.object({ productId: z.number().int(), qty: z.number().int().min(0) })) })
      .parse(req.body);
    const result = await tx(async (db) => {
      const b = await getBooking(db, id, true);
      if (!OPEN.includes(b.status)) throw conflict('Bron yopilgan');
      const prev = await query(`SELECT * FROM order_items WHERE booking_id = $1 AND kind = 'agreed' AND deleted_at IS NULL`, [id], db);
      const prevPrice = new Map(prev.map((r) => [r.product_id, r.unit_price]));
      await query(`DELETE FROM order_items WHERE booking_id = $1 AND kind = 'agreed'`, [id], db);
      const wanted = items.filter((i) => i.qty > 0);
      for (const it of wanted) {
        const p = await one('SELECT id, name, price, is_active FROM products WHERE id = $1', [it.productId], db);
        if (!p) throw notFound(`Mahsulot topilmadi: ${it.productId}`);
        const price = prevPrice.get(p.id) ?? p.price;
        await query(
          `INSERT INTO order_items (booking_id, product_id, name, unit_price, qty, kind, created_by) VALUES ($1,$2,$3,$4,$5,'agreed',$6)`,
          [id, p.id, p.name, price, it.qty, req.user!.id],
          db,
        );
      }
      await query(`UPDATE bookings SET food_agreed_at = now() WHERE id = $1`, [id], db);
      const total = (await one(`SELECT COALESCE(SUM(qty*unit_price),0)::int AS t FROM order_items WHERE booking_id=$1 AND kind='agreed'`, [id], db))!.t;
      await audit(db, req.user!.id, 'booking.food_agreed', 'booking', id, {
        room: b.room_name, customer: b.customer_name, count: wanted.length, total,
      });
      return b;
    });
    emitBooking(result, 'items:changed');
    res.json({ items: await itemsOf(id) });
  }),
);

/**
 * O'tirish davomida qo'shish. clientKey — har bir bosish uchun telefonda yaratilgan UUID:
 * internet uzilib so'rov qayta yuborilsa ham qator bir marta yoziladi.
 */
bookingsRouter.post(
  '/:id/items',
  requireRole(...STAFF),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const b = z.object({ productId: z.number().int(), qty: z.number().int().min(1).max(500).default(1), clientKey: z.string().uuid().optional() }).parse(req.body);
    const { item, booking, duplicate } = await tx(async (db) => {
      const booking = await getBooking(db, id, true);
      if (booking.status !== 'seated') throw conflict('Bu xonada hozir o‘tirish yo‘q');
      if (b.clientKey) {
        const existing = await one(`SELECT * FROM order_items WHERE booking_id = $1 AND client_key = $2`, [id, b.clientKey], db);
        if (existing) return { item: existing, booking, duplicate: true };
      }
      const p = await one('SELECT id, name, price, is_active FROM products WHERE id = $1', [b.productId], db);
      if (!p || !p.is_active) throw notFound('Mahsulot topilmadi yoki sotuvda yo‘q');
      const item = await one(
        `INSERT INTO order_items (booking_id, product_id, name, unit_price, qty, kind, client_key, created_by)
         VALUES ($1,$2,$3,$4,$5,'extra',$6,$7) RETURNING *`,
        [id, p.id, p.name, p.price, b.qty, b.clientKey ?? null, req.user!.id],
        db,
      );
      await audit(db, req.user!.id, 'item.add', 'booking', id, { room: booking.room_name, name: p.name, qty: b.qty, unitPrice: p.price, itemId: item.id });
      return { item, booking, duplicate: false };
    });
    if (!duplicate) emitBooking(booking, 'items:changed', { action: 'add', by: req.user!.name, byId: req.user!.id, name: item.name, qty: item.qty, room: booking.room_name });
    res.status(duplicate ? 200 : 201).json({
      id: item.id, productId: item.product_id, name: item.name, unitPrice: item.unit_price, qty: item.qty, kind: item.kind, createdAt: item.created_at, duplicate,
    });
  }),
);

/**
 * Qatorni o'chirish (aslida o'chirilmaydi — belgilanadi va tarixda qoladi).
 * Ofitsiant: faqat o'zi yozgan qo'shimchani, sozlamadagi daqiqalar ichida.
 * Admin/egasi: istalganini, sababini yozib.
 */
bookingsRouter.delete(
  '/:id/items/:itemId',
  requireRole(...STAFF),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const itemId = Number(req.params.itemId);
    const { reason } = z.object({ reason: z.string().max(200).optional() }).parse(req.body ?? {});
    const user = req.user!;
    const booking = await tx(async (db) => {
      const booking = await getBooking(db, id, true);
      if (booking.status === 'closed' || booking.status === 'cancelled') throw conflict('Hisob yopilgan');
      const it = await one(`SELECT * FROM order_items WHERE id = $1 AND booking_id = $2 FOR UPDATE`, [itemId, id], db);
      if (!it || it.deleted_at) throw notFound('Qator topilmadi');
      if (user.role === 'waiter') {
        const windowMin = await getSetting<number>('waiter_delete_minutes', db);
        const ageMin = (Date.now() - new Date(it.created_at).getTime()) / 60000;
        if (it.created_by !== user.id || it.kind !== 'extra') throw forbidden('Faqat o‘zingiz yozgan qatorni o‘chira olasiz');
        if (ageMin > windowMin) throw forbidden(`${windowMin} daqiqadan o‘tdi — administratorga ayting`);
      } else if (it.created_by !== user.id && !reason) {
        throw badRequest('Sababini yozing');
      }
      await query(`UPDATE order_items SET deleted_at = now(), deleted_by = $2, delete_reason = $3 WHERE id = $1`, [itemId, user.id, reason ?? null], db);
      await audit(db, user.id, 'item.delete', 'booking', id, {
        room: booking.room_name, name: it.name, qty: it.qty, unitPrice: it.unit_price, sum: it.qty * it.unit_price, reason: reason ?? null, itemId,
      });
      return booking;
    });
    emitBooking(booking, 'items:changed', { action: 'delete', by: user.name, byId: user.id, room: booking.room_name });
    res.json({ ok: true });
  }),
);

bookingsRouter.get(
  '/:id/bill',
  requireRole(...STAFF),
  ah(async (req, res) => {
    res.json(await computeBill(pool, Number(req.params.id)));
  }),
);

/** To'lov. Qoldiq to'liq to'lansa — hisob yopiladi, xona bo'shaydi. */
bookingsRouter.post(
  '/:id/payments',
  requireRole(...MANAGERS),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const b = z.object({ method: Method, amount: z.number().int().positive().optional() }).parse(req.body);
    const out = await tx(async (db) => {
      const booking = await getBooking(db, id, true);
      if (booking.status !== 'seated') throw conflict('To‘lov faqat ochiq o‘tirish uchun');
      const bill = await computeBill(db, id);
      if (bill.due === 0 && bill.total === 0) throw conflict('Hisobda hech narsa yo‘q');
      const amount = b.amount ?? bill.due;
      if (amount <= 0) throw conflict('Hisob allaqachon to‘langan');
      if (amount > bill.due) throw badRequest(`To‘lanishi kerak: ${bill.due}`);
      await query(`INSERT INTO payments (booking_id, amount, method, kind, created_by) VALUES ($1,$2,$3,'final',$4)`, [id, amount, b.method, req.user!.id], db);
      const closed = amount === bill.due;
      if (closed) await query(`UPDATE bookings SET status = 'closed', closed_at = now() WHERE id = $1`, [id], db);
      await audit(db, req.user!.id, 'payment', 'booking', id, {
        room: booking.room_name, customer: booking.customer_name, amount, method: b.method, total: bill.total, closed,
      });
      return { booking, closed };
    });
    emitBooking(out.booking, 'bill:paid', { closed: out.closed });
    emitStaff('board:changed', { bookingId: id });
    res.status(201).json({ closed: out.closed, bill: await computeBill(pool, id) });
  }),
);
