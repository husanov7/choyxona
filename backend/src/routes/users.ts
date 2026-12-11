import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { audit } from '../audit.js';
import { forgetUser, requireRole } from '../auth.js';
import { one, query, tx } from '../db.js';
import { ah, badRequest, notFound } from '../errors.js';
import { normalizePhone, PhoneSchema } from '../services/bookings.js';

/** Xodimlarni faqat egasi boshqaradi */
export const usersRouter = Router();
usersRouter.use(requireRole('owner'));

const pub = `id, name, phone, role, is_active AS "isActive", created_at AS "createdAt"`;

usersRouter.get(
  '/',
  ah(async (_req, res) => {
    res.json(await query(`SELECT ${pub} FROM users ORDER BY role, name`));
  }),
);

/** Taxmin qilish oson PINlar: 1111, 1234, 4321, 0000 … */
export function weakPin(pin: string) {
  const d = pin.split('').map(Number);
  const same = d.every((x) => x === d[0]);
  const up = d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  const down = d.every((x, i) => i === 0 || x === d[i - 1] - 1);
  return same || up || down;
}

const UserInput = z.object({
  name: z.string().min(2),
  role: z.enum(['owner', 'admin', 'waiter']),
  phone: PhoneSchema.optional(),
  password: z.string().min(8, 'Parol kamida 8 belgi').max(200).optional(),
  pin: z.string().regex(/^\d{4}$/).refine((p) => !weakPin(p), 'PIN juda oson (1111, 1234 kabi). Boshqasini tanlang').optional(),
});

usersRouter.post(
  '/',
  ah(async (req, res) => {
    const b = UserInput.parse(req.body);
    if (b.role === 'waiter' && !b.pin) throw badRequest('Ofitsiant uchun 4 xonali PIN kerak');
    if (b.role !== 'waiter' && (!b.phone || !b.password)) throw badRequest('Telefon va parol kerak');
    const user = await tx(async (db) => {
      const u = await one(
        `INSERT INTO users (name, role, phone, password_hash, pin_hash) VALUES ($1,$2,$3,$4,$5) RETURNING ${pub}`,
        [
          b.name,
          b.role,
          b.phone ? normalizePhone(b.phone) : null,
          b.password ? await bcrypt.hash(b.password, 10) : null,
          b.pin ? await bcrypt.hash(b.pin, 10) : null,
        ],
        db,
      );
      await audit(db, req.user!.id, 'user.create', 'user', u.id, { name: b.name, role: b.role });
      return u;
    });
    res.status(201).json(user);
  }),
);

usersRouter.patch(
  '/:id',
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const b = UserInput.partial().extend({ isActive: z.boolean().optional() }).parse(req.body);
    const user = await tx(async (db) => {
      const cur = await one('SELECT * FROM users WHERE id = $1 FOR UPDATE', [id], db);
      if (!cur) throw notFound('Xodim topilmadi');
      if (id === req.user!.id && (b.isActive === false || (b.role && b.role !== 'owner'))) throw badRequest('O‘zingizni o‘chira yoki rolingizni tushira olmaysiz');
      const u = await one(
        `UPDATE users SET name = $2, role = $3, phone = $4, is_active = $5,
           password_hash = COALESCE($6, password_hash), pin_hash = COALESCE($7, pin_hash),
           -- Parol/PIN, rol yoki holat o'zgarsa — eski tokenlar bekor; yangi parol bloklashni ham ochadi
           token_version = token_version + CASE WHEN $8 THEN 1 ELSE 0 END,
           failed_logins = CASE WHEN $6::text IS NOT NULL OR $7::text IS NOT NULL THEN 0 ELSE failed_logins END,
           locked_until = CASE WHEN $6::text IS NOT NULL OR $7::text IS NOT NULL THEN NULL ELSE locked_until END
         WHERE id = $1 RETURNING ${pub}`,
        [
          id,
          b.name ?? cur.name,
          b.role ?? cur.role,
          b.phone ? normalizePhone(b.phone) : cur.phone,
          b.isActive ?? cur.is_active,
          b.password ? await bcrypt.hash(b.password, 10) : null,
          b.pin ? await bcrypt.hash(b.pin, 10) : null,
          !!(b.password || b.pin) || (b.role !== undefined && b.role !== cur.role) || (b.isActive !== undefined && b.isActive !== cur.is_active),
        ],
        db,
      );
      forgetUser(id);
      await audit(db, req.user!.id, 'user.update', 'user', id, {
        name: u.name,
        changes: Object.keys(b).filter((k) => k !== 'password' && k !== 'pin'),
        passwordChanged: !!b.password || !!b.pin,
      });
      return u;
    });
    res.json(user);
  }),
);
