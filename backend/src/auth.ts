import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { one } from './db.js';
import { HttpError } from './errors.js';

export type Role = 'owner' | 'admin' | 'waiter';
export interface AuthUser {
  id: number;
  name: string;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signToken(u: AuthUser & { tokenVersion: number }) {
  return jwt.sign({ sub: u.id, name: u.name, role: u.role, tv: u.tokenVersion }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
    algorithm: 'HS256',
  });
}

/**
 * Tokenni tekshirish + bazadan xodimning hozirgi holatini olish.
 * Xodim o'chirilsa, roli o'zgarsa yoki paroli/PINi almashtirilsa — eski token darhol ishlamay qoladi.
 * Har so'rovda bazaga bormaslik uchun natija 10 soniya xotirada turadi.
 */
const cache = new Map<number, { at: number; row: { name: string; role: Role; is_active: boolean; token_version: number } | undefined }>();
const CACHE_MS = 10_000;

export function forgetUser(id: number) {
  cache.delete(id);
}

export async function authenticate(token: string): Promise<AuthUser> {
  let p: jwt.JwtPayload;
  try {
    p = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] }) as jwt.JwtPayload;
  } catch {
    throw new HttpError(401, 'Sessiya tugagan, qayta kiring');
  }
  const id = Number(p.sub);
  let c = cache.get(id);
  if (!c || Date.now() - c.at > CACHE_MS) {
    const row = await one('SELECT name, role, is_active, token_version FROM users WHERE id = $1', [id]);
    c = { at: Date.now(), row };
    cache.set(id, c);
  }
  const u = c.row;
  if (!u || !u.is_active || u.token_version !== (p.tv ?? 0)) throw new HttpError(401, 'Sessiya tugagan, qayta kiring');
  return { id, name: u.name, role: u.role };
}

/** Faqat tizimga kirgan va ko'rsatilgan rollardagi xodimlarni o'tkazadi */
export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const h = req.headers.authorization;
    if (!h?.startsWith('Bearer ')) return next(new HttpError(401, 'Tizimga kiring'));
    authenticate(h.slice(7))
      .then((user) => {
        req.user = user;
        if (roles.length && !roles.includes(user.role)) return next(new HttpError(403, 'Bu amal uchun ruxsat yo‘q'));
        next();
      })
      .catch(next);
  };
}

export const STAFF: Role[] = ['owner', 'admin', 'waiter'];
export const MANAGERS: Role[] = ['owner', 'admin'];
