import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { audit } from '../audit.js';
import { requireRole, signToken, STAFF } from '../auth.js';
import { config } from '../config.js';
import { one, pool, query } from '../db.js';
import { ah, HttpError } from '../errors.js';
import { normalizePhone } from '../services/bookings.js';

export const authRouter = Router();

/** IP bo'yicha umumiy cheklov (asosiy himoya — quyidagi hisob bo'yicha bloklash) */
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 100, standardHeaders: true, legacyHeaders: false, message: { error: 'Juda ko‘p urinish. Birozdan keyin qayta urinib ko‘ring' } });

// Foydalanuvchi topilmasa ham bcrypt ishlaydi — javob vaqtidan "bunday xodim bor-yo'q"ligini bilib bo'lmasin
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 10);

async function checkSecret(user: any, secret: string, hashField: 'password_hash' | 'pin_hash') {
  if (user?.locked_until && new Date(user.locked_until) > new Date()) {
    const min = Math.ceil((new Date(user.locked_until).getTime() - Date.now()) / 60000);
    throw new HttpError(429, `Ko‘p marta xato kiritildi. ${min} daqiqadan keyin urinib ko‘ring yoki egasiga ayting`);
  }
  const ok = await bcrypt.compare(secret, user?.[hashField] ?? DUMMY_HASH);
  if (!user || !user[hashField]) return false;
  if (ok) {
    if (user.failed_logins || user.locked_until) await query('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = $1', [user.id]);
    return true;
  }
  const failed = user.failed_logins + 1;
  if (failed >= config.maxFailedLogins) {
    await query(`UPDATE users SET failed_logins = 0, locked_until = now() + make_interval(mins => $2) WHERE id = $1`, [user.id, config.lockMinutes]);
    await audit(pool, null, 'auth.locked', 'user', user.id, { name: user.name, minutes: config.lockMinutes });
    throw new HttpError(429, `Ko‘p marta xato kiritildi. ${config.lockMinutes} daqiqadan keyin urinib ko‘ring yoki egasiga ayting`);
  }
  await query('UPDATE users SET failed_logins = $2 WHERE id = $1', [user.id, failed]);
  return false;
}

function issue(u: any) {
  const user = { id: u.id, name: u.name, role: u.role };
  return { token: signToken({ ...user, tokenVersion: u.token_version }), user };
}

/** Egasi va administrator: telefon + parol */
authRouter.post(
  '/login',
  loginLimiter,
  ah(async (req, res) => {
    const body = z.object({ phone: z.string().min(9).max(20), password: z.string().min(1).max(200) }).parse(req.body);
    const u = await one(`SELECT * FROM users WHERE phone = $1 AND is_active AND role IN ('owner','admin')`, [normalizePhone(body.phone)]);
    if (!(await checkSecret(u, body.password, 'password_hash'))) throw new HttpError(401, 'Telefon yoki parol noto‘g‘ri');
    res.json(issue(u));
  }),
);

/** Ofitsiantlar ro'yxati (PIN bilan kirish ekrani uchun) — faqat ismlar */
authRouter.get(
  '/waiters',
  ah(async (_req, res) => {
    res.json(await query(`SELECT id, name FROM users WHERE role = 'waiter' AND is_active ORDER BY name`));
  }),
);

/** Ofitsiant: ismini tanlab, 4 xonali PIN kiritadi. 5 marta xato — 15 daqiqa bloklanadi. */
authRouter.post(
  '/pin',
  loginLimiter,
  ah(async (req, res) => {
    const body = z.object({ userId: z.number().int(), pin: z.string().regex(/^\d{4}$/) }).parse(req.body);
    const u = await one(`SELECT * FROM users WHERE id = $1 AND is_active AND role = 'waiter'`, [body.userId]);
    if (!(await checkSecret(u, body.pin, 'pin_hash'))) throw new HttpError(401, 'PIN noto‘g‘ri');
    res.json(issue(u));
  }),
);

authRouter.get(
  '/me',
  requireRole(...STAFF),
  ah(async (req, res) => {
    res.json(req.user);
  }),
);
