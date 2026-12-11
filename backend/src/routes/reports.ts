import { Router } from 'express';
import { z } from 'zod';
import { audit } from '../audit.js';
import { MANAGERS, requireRole } from '../auth.js';
import { config } from '../config.js';
import { one, query, tx } from '../db.js';
import { ah, forbidden } from '../errors.js';
import { computeBill } from '../services/bookings.js';
import { pool } from '../db.js';

export const reportsRouter = Router();

function todayInTz() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone }).format(new Date());
}

/**
 * Kunlik hisobot. Kun — hisob yopilgan (to'langan) sana bo'yicha, Toshkent vaqtida.
 * Administrator faqat bugungi kunni ko'radi, egasi — istalgan kunni.
 */
reportsRouter.get(
  '/daily',
  requireRole(...MANAGERS),
  ah(async (req, res) => {
    const { date } = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(todayInTz()) }).parse(req.query);
    if (req.user!.role === 'admin' && date !== todayInTz()) throw forbidden('Administrator faqat bugungi hisobotni ko‘radi');
    const tz = config.timezone;
    const closed = await query(
      `SELECT b.id, b.room_id AS "roomId", r.name AS "roomName", b.guests
       FROM bookings b JOIN rooms r ON r.id = b.room_id
       WHERE b.status = 'closed' AND (b.closed_at AT TIME ZONE $2)::date = $1::date`,
      [date, tz],
    );
    let revenue = 0;
    const byRoom = new Map<number, { roomId: number; roomName: string; sessions: number; revenue: number }>();
    for (const b of closed) {
      const bill = await computeBill(pool, b.id);
      revenue += bill.total;
      const r = byRoom.get(b.roomId) ?? { roomId: b.roomId, roomName: b.roomName, sessions: 0, revenue: 0 };
      r.sessions += 1;
      r.revenue += bill.total;
      byRoom.set(b.roomId, r);
    }
    const ids = closed.map((b) => b.id);
    const byMethod = await query(
      `SELECT method, SUM(amount)::int AS amount FROM payments WHERE booking_id = ANY($1::int[]) GROUP BY method ORDER BY method`,
      [ids],
    );
    const topProducts = await query(
      `SELECT name, SUM(qty)::int AS qty, SUM(qty * unit_price)::int AS sum
       FROM order_items WHERE booking_id = ANY($1::int[]) AND deleted_at IS NULL
       GROUP BY name ORDER BY sum DESC LIMIT 10`,
      [ids],
    );
    const deleted = await one(
      `SELECT COUNT(*)::int AS count, COALESCE(SUM(qty * unit_price), 0)::int AS sum
       FROM order_items WHERE deleted_at IS NOT NULL AND (deleted_at AT TIME ZONE $2)::date = $1::date`,
      [date, tz],
    );
    const priceChanges = await one(
      `SELECT COUNT(*)::int AS count FROM price_history WHERE old_price IS NOT NULL AND (changed_at AT TIME ZONE $2)::date = $1::date`,
      [date, tz],
    );
    const cancelled = await one(
      `SELECT COUNT(*)::int AS count FROM audit_log WHERE action = 'booking.cancel' AND (created_at AT TIME ZONE $2)::date = $1::date`,
      [date, tz],
    );
    const guests = closed.reduce((s, b) => s + b.guests, 0);
    res.json({
      date,
      revenue,
      sessions: closed.length,
      guests,
      averageBill: closed.length ? Math.round(revenue / closed.length) : 0,
      byMethod,
      byRoom: [...byRoom.values()].sort((a, b) => b.revenue - a.revenue),
      topProducts,
      attention: { deletedItems: deleted, priceChanges: priceChanges!.count, cancelledBookings: cancelled!.count },
    });
  }),
);

export const historyRouter = Router();

const TYPES: Record<string, string[]> = {
  deleted: ['item.delete', 'booking.cancel'],
  prices: ['product.price', 'category.price_change', 'product.create', 'product.update'],
  bookings: ['booking.create', 'booking.update', 'booking.confirm', 'booking.cancel', 'booking.seat', 'booking.walk_in', 'booking.food_agreed', 'booking.online_request'],
  payments: ['payment'],
  items: ['item.add', 'item.delete'],
};

/** Tarix: kim, qachon, nima qildi. Administrator — faqat bugun, egasi — hammasi. */
historyRouter.get(
  '/',
  requireRole(...MANAGERS),
  ah(async (req, res) => {
    const q = z
      .object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(todayInTz()),
        type: z.enum(['all', 'deleted', 'prices', 'bookings', 'payments', 'items']).default('all'),
        bookingId: z.coerce.number().int().optional(),
        q: z.string().max(100).optional(),
        limit: z.coerce.number().int().min(1).max(500).default(200),
      })
      .parse(req.query);
    if (req.user!.role === 'admin' && q.date !== todayInTz()) throw forbidden('Administrator faqat bugungi tarixni ko‘radi');
    const actions = q.type === 'all' ? null : TYPES[q.type];
    res.json(
      await query(
        `SELECT a.id, a.created_at AS "createdAt", a.action, a.entity, a.entity_id AS "entityId", a.data,
                u.name AS "actorName", u.role AS "actorRole"
         FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
         WHERE (a.created_at AT TIME ZONE $1)::date = $2::date
           AND ($3::text[] IS NULL OR a.action = ANY($3))
           AND ($4::int IS NULL OR (a.entity = 'booking' AND a.entity_id = $4))
           AND ($5::text IS NULL OR a.data::text ILIKE '%' || $5 || '%' OR u.name ILIKE '%' || $5 || '%')
         ORDER BY a.created_at DESC, a.id DESC LIMIT $6`,
        [config.timezone, q.date, actions, q.bookingId ?? null, q.q ?? null, q.limit],
      ),
    );
  }),
);

export const settingsRouter = Router();

settingsRouter.get(
  '/',
  requireRole(...MANAGERS),
  ah(async (_req, res) => {
    const rows = await query('SELECT key, value FROM settings ORDER BY key');
    res.json(Object.fromEntries(rows.map((r) => [r.key, r.value])));
  }),
);

settingsRouter.patch(
  '/',
  requireRole('owner'),
  ah(async (req, res) => {
    const b = z
      .object({
        block_minutes: z.number().int().min(30).max(1440),
        service_fee_percent: z.number().min(0).max(50),
        waiter_delete_minutes: z.number().int().min(0).max(120),
      })
      .partial()
      .parse(req.body);
    await tx(async (db) => {
      for (const [k, v] of Object.entries(b)) {
        const old = await one('SELECT value FROM settings WHERE key = $1', [k], db);
        await query('UPDATE settings SET value = $2 WHERE key = $1', [k, JSON.stringify(v)], db);
        await audit(db, req.user!.id, 'settings.update', 'settings', null, { key: k, before: old?.value, after: v });
      }
    });
    const rows = await query('SELECT key, value FROM settings ORDER BY key');
    res.json(Object.fromEntries(rows.map((r) => [r.key, r.value])));
  }),
);
