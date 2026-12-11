import { Router } from 'express';
import { z } from 'zod';
import { audit } from '../audit.js';
import { MANAGERS, requireRole, STAFF } from '../auth.js';
import { config } from '../config.js';
import { one, pool, query, tx } from '../db.js';
import { ah, notFound } from '../errors.js';
import { availability } from '../services/bookings.js';

export const roomsRouter = Router();

const cols = `id, name, capacity, kind, sort, is_active AS "isActive"`;

roomsRouter.get(
  '/',
  requireRole(...STAFF),
  ah(async (_req, res) => {
    res.json(await query(`SELECT ${cols} FROM rooms ORDER BY sort, id`));
  }),
);

/** "Shu vaqtga mos xonalar": kun, soat, kishi soni, taxminiy davomiylik */
roomsRouter.get(
  '/availability',
  requireRole(...MANAGERS),
  ah(async (req, res) => {
    const q = z
      .object({
        startsAt: z.coerce.date(),
        guests: z.coerce.number().int().positive(),
        minutes: z.coerce.number().int().positive().optional(),
        excludeBookingId: z.coerce.number().int().optional(),
      })
      .parse(req.query);
    res.json(await availability(pool, q.startsAt, q.guests, q.minutes ?? null, q.excludeBookingId ?? null));
  }),
);

/** Bronlar taxtasi: tanlangan kun uchun har bir xona va undagi bronlar */
roomsRouter.get(
  '/board',
  requireRole(...STAFF),
  ah(async (req, res) => {
    const { date } = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(req.query);
    const rooms = await query(`SELECT ${cols} FROM rooms WHERE is_active ORDER BY sort, id`);
    const bookings = await query(
      `SELECT b.id, b.room_id AS "roomId", b.starts_at AS "startsAt", b.est_minutes AS "estMinutes", b.guests,
              b.status, b.deposit, b.note, b.food_agreed_at AS "foodAgreedAt", b.seated_at AS "seatedAt", b.closed_at AS "closedAt",
              c.name AS "customerName", c.phone AS "customerPhone"
       FROM bookings b JOIN customers c ON c.id = b.customer_id
       WHERE (b.starts_at AT TIME ZONE $2)::date = $1::date
          OR (b.status = 'seated' AND (b.starts_at AT TIME ZONE $2)::date < $1::date)
       ORDER BY b.starts_at`,
      [date, config.timezone],
    );
    res.json(rooms.map((r) => ({ ...r, bookings: bookings.filter((b) => b.roomId === r.id && b.status !== 'cancelled') })));
  }),
);

const RoomInput = z.object({
  name: z.string().min(1),
  capacity: z.number().int().positive(),
  kind: z.enum(['room', 'open']).default('room'),
  sort: z.number().int().default(0),
});

roomsRouter.post(
  '/',
  requireRole('owner'),
  ah(async (req, res) => {
    const b = RoomInput.parse(req.body);
    const room = await tx(async (db) => {
      const r = await one(`INSERT INTO rooms (name, capacity, kind, sort) VALUES ($1,$2,$3,$4) RETURNING ${cols}`, [b.name, b.capacity, b.kind, b.sort], db);
      await audit(db, req.user!.id, 'room.create', 'room', r.id, b);
      return r;
    });
    res.status(201).json(room);
  }),
);

roomsRouter.patch(
  '/:id',
  requireRole('owner'),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const b = RoomInput.partial().extend({ isActive: z.boolean().optional() }).parse(req.body);
    const room = await tx(async (db) => {
      const cur = await one('SELECT * FROM rooms WHERE id = $1 FOR UPDATE', [id], db);
      if (!cur) throw notFound('Xona topilmadi');
      const r = await one(
        `UPDATE rooms SET name=$2, capacity=$3, kind=$4, sort=$5, is_active=$6 WHERE id=$1 RETURNING ${cols}`,
        [id, b.name ?? cur.name, b.capacity ?? cur.capacity, b.kind ?? cur.kind, b.sort ?? cur.sort, b.isActive ?? cur.is_active],
        db,
      );
      await audit(db, req.user!.id, 'room.update', 'room', id, { before: { name: cur.name, capacity: cur.capacity }, after: b });
      return r;
    });
    res.json(room);
  }),
);
