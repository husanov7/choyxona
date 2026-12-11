import type { NextFunction, Request, Response } from 'express';
import { z, ZodError } from 'zod';

// Xato xabarlari o'zbekcha
z.config(z.locales.uz());

/** Maydon nomlari — xato xabarida qaysi joy noto'g'ri ekani ko'rinsin */
const LABEL: Record<string, string> = {
  customerName: 'Mijoz ismi', customerPhone: 'Telefon', name: 'Ism', phone: 'Telefon', startsAt: 'Vaqt', guests: 'Kishi soni',
  estMinutes: 'Davomiylik', deposit: 'Zakalat', depositMethod: 'To‘lov usuli', note: 'Izoh', roomId: 'Xona', productId: 'Mahsulot',
  qty: 'Soni', price: 'Narx', amount: 'Summa', method: 'To‘lov usuli', password: 'Parol', pin: 'PIN', reason: 'Sabab', percent: 'Foiz',
  capacity: 'Sig‘im', date: 'Sana', items: 'Mahsulotlar',
};

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

export const badRequest = (m: string, d?: unknown) => new HttpError(400, m, d);
export const notFound = (m = 'Topilmadi') => new HttpError(404, m);
export const forbidden = (m = 'Ruxsat yo‘q') => new HttpError(403, m);
export const conflict = (m: string, d?: unknown) => new HttpError(409, m, d);

/** async route xatolarini Express'ga uzatish */
export const ah =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) =>
    fn(req, res, next).catch(next);

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    const i = err.issues[0];
    const field = i?.path.find((p) => typeof p === 'string') as string | undefined;
    const label = field ? LABEL[field] ?? field : null;
    return res.status(400).json({ error: label ? `${label}: ${i.message}` : i?.message ?? 'Ma’lumot noto‘g‘ri', details: z.flattenError(err) });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  console.error(err);
  return res.status(500).json({ error: 'Serverda xato' });
}
