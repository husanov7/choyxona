import { Router } from 'express';
import { z } from 'zod';
import { audit } from '../audit.js';
import { requireRole, STAFF } from '../auth.js';
import { type Db, one, query, tx } from '../db.js';
import { ah, badRequest, notFound } from '../errors.js';

export const menuRouter = Router();

const productCols = `p.id, p.name, p.price, p.category_id AS "categoryId", cat.name AS category, p.is_active AS "isActive", p.updated_at AS "updatedAt"`;

export async function loadMenu(db?: Db, onlyActive = true) {
  const categories = await query(`SELECT id, name, sort FROM categories ORDER BY sort, id`, [], db);
  const products = await query(
    `SELECT ${productCols} FROM products p JOIN categories cat ON cat.id = p.category_id
     ${onlyActive ? 'WHERE p.is_active' : ''} ORDER BY cat.sort, p.name`,
    [],
    db,
  );
  return categories.map((c) => ({ ...c, products: products.filter((p) => p.categoryId === c.id) }));
}

/** Butun menyu (xodimlar uchun; egasi ?all=1 bilan sotuvdan olinganlarini ham ko'radi) */
menuRouter.get(
  '/',
  requireRole(...STAFF),
  ah(async (req, res) => {
    const all = req.query.all === '1' && req.user!.role === 'owner';
    res.json(await loadMenu(undefined, !all));
  }),
);

/** Eng ko'p qo'shiladiganlar: oxirgi 30 kunda o'tirish paytida eng ko'p qo'shilgan mahsulotlar */
menuRouter.get(
  '/favorites',
  requireRole(...STAFF),
  ah(async (req, res) => {
    const limit = Math.min(Number(req.query.limit ?? 8), 20);
    res.json(
      await query(
        `SELECT p.id, p.name, p.price, COUNT(oi.id)::int AS times
         FROM products p
         JOIN order_items oi ON oi.product_id = p.id AND oi.kind = 'extra' AND oi.deleted_at IS NULL
                            AND oi.created_at > now() - interval '30 days'
         WHERE p.is_active
         GROUP BY p.id ORDER BY times DESC, p.name LIMIT $1`,
        [limit],
      ),
    );
  }),
);

menuRouter.get(
  '/products/:id/price-history',
  requireRole('owner', 'admin'),
  ah(async (req, res) => {
    res.json(
      await query(
        `SELECT h.id, h.old_price AS "oldPrice", h.new_price AS "newPrice", h.changed_at AS "changedAt", u.name AS "changedBy"
         FROM price_history h LEFT JOIN users u ON u.id = h.changed_by
         WHERE h.product_id = $1 ORDER BY h.changed_at DESC, h.id DESC`,
        [Number(req.params.id)],
      ),
    );
  }),
);

menuRouter.post(
  '/categories',
  requireRole('owner'),
  ah(async (req, res) => {
    const b = z.object({ name: z.string().min(1), sort: z.number().int().default(0) }).parse(req.body);
    const c = await tx(async (db) => {
      const row = await one(`INSERT INTO categories (name, sort) VALUES ($1,$2) RETURNING id, name, sort`, [b.name, b.sort], db);
      await audit(db, req.user!.id, 'category.create', 'category', row.id, b);
      return row;
    });
    res.status(201).json(c);
  }),
);

menuRouter.post(
  '/products',
  requireRole('owner'),
  ah(async (req, res) => {
    const b = z.object({ name: z.string().min(1), price: z.number().int().min(0), categoryId: z.number().int() }).parse(req.body);
    const p = await tx(async (db) => {
      const row = await one(`INSERT INTO products (name, price, category_id) VALUES ($1,$2,$3) RETURNING id`, [b.name.trim(), b.price, b.categoryId], db);
      await query(`INSERT INTO price_history (product_id, old_price, new_price, changed_by) VALUES ($1, NULL, $2, $3)`, [row.id, b.price, req.user!.id], db);
      await audit(db, req.user!.id, 'product.create', 'product', row.id, { name: b.name, price: b.price });
      return one(`SELECT ${productCols} FROM products p JOIN categories cat ON cat.id = p.category_id WHERE p.id = $1`, [row.id], db);
    });
    res.status(201).json(p);
  }),
);

async function setPrice(db: Db, productId: number, newPrice: number, actorId: number) {
  const cur = await one('SELECT id, name, price FROM products WHERE id = $1 FOR UPDATE', [productId], db);
  if (!cur) throw notFound('Mahsulot topilmadi');
  if (cur.price === newPrice) return cur;
  await query(`UPDATE products SET price = $2, updated_at = now() WHERE id = $1`, [productId, newPrice], db);
  await query(`INSERT INTO price_history (product_id, old_price, new_price, changed_by) VALUES ($1,$2,$3,$4)`, [productId, cur.price, newPrice, actorId], db);
  await audit(db, actorId, 'product.price', 'product', productId, { name: cur.name, oldPrice: cur.price, newPrice });
  return { ...cur, price: newPrice };
}

/**
 * Mahsulotni o'zgartirish. Narx o'zgarsa — tarixga yoziladi.
 * Eski buyurtma qatorlari o'z narxini saqlab qoladi (order_items.unit_price).
 */
menuRouter.patch(
  '/products/:id',
  requireRole('owner'),
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const b = z
      .object({ name: z.string().min(1), price: z.number().int().min(0), categoryId: z.number().int(), isActive: z.boolean() })
      .partial()
      .parse(req.body);
    const p = await tx(async (db) => {
      const cur = await one('SELECT * FROM products WHERE id = $1 FOR UPDATE', [id], db);
      if (!cur) throw notFound('Mahsulot topilmadi');
      if (b.price !== undefined) await setPrice(db, id, b.price, req.user!.id);
      if (b.name !== undefined || b.categoryId !== undefined || b.isActive !== undefined) {
        await query(`UPDATE products SET name=$2, category_id=$3, is_active=$4, updated_at=now() WHERE id=$1`, [
          id,
          b.name ?? cur.name,
          b.categoryId ?? cur.category_id,
          b.isActive ?? cur.is_active,
        ], db);
        await audit(db, req.user!.id, 'product.update', 'product', id, { name: b.name ?? cur.name, isActive: b.isActive ?? cur.is_active });
      }
      return one(`SELECT ${productCols} FROM products p JOIN categories cat ON cat.id = p.category_id WHERE p.id = $1`, [id], db);
    });
    res.json(p);
  }),
);

/** Bo'limdagi barcha narxlarni foizga oshirish/kamaytirish, yaxlitlab */
menuRouter.post(
  '/categories/:id/price-change',
  requireRole('owner'),
  ah(async (req, res) => {
    const categoryId = Number(req.params.id);
    const b = z.object({ percent: z.number().min(-90).max(500), roundTo: z.number().int().positive().default(500) }).parse(req.body);
    if (b.percent === 0) throw badRequest('Foiz 0 bo‘lmasin');
    const changed = await tx(async (db) => {
      const products = await query('SELECT id, name, price FROM products WHERE category_id = $1 AND is_active ORDER BY id', [categoryId], db);
      if (!products.length) throw notFound('Bo‘limda mahsulot yo‘q');
      const out = [];
      for (const p of products) {
        const next = Math.max(0, Math.round((p.price * (1 + b.percent / 100)) / b.roundTo) * b.roundTo);
        if (next !== p.price) {
          await setPrice(db, p.id, next, req.user!.id);
          out.push({ id: p.id, name: p.name, oldPrice: p.price, newPrice: next });
        }
      }
      await audit(db, req.user!.id, 'category.price_change', 'category', categoryId, { percent: b.percent, roundTo: b.roundTo, count: out.length });
      return out;
    });
    res.json({ changed });
  }),
);
