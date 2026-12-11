import bcrypt from 'bcryptjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, query, tx } from './db.js';
import { migrate } from './migrate.js';

/** Boshlang'ich ma'lumotlar: xonalar, to'liq menyu, xodimlar. Narxlar — namuna, keyin admin paneldan o'zgartiriladi. */
export const MENU: Record<string, [string, number][]> = {
  Suvlar: [
    ['Hydrolife 0.5 L', 4000], ['Hydrolife 1 L', 6000], ['Hydrolife 1.5 L', 7000],
    ['Nestle 0.5 L', 4000], ['Nestle 1.5 L', 7000],
    ['Bonaqua gazli 0.5 L', 5000], ['Bonaqua gazsiz 1 L', 7000],
    ['Montella 1 L', 8000], ['Borjomi 0.5 L', 15000], ['Essentuki 0.5 L', 14000],
  ],
  Ichimliklar: [
    ['Coca-Cola 0.5 L', 8000], ['Coca-Cola 1 L', 12000], ['Coca-Cola 1.5 L', 15000],
    ['Fanta 1 L', 12000], ['Sprite 1 L', 12000], ['Pepsi 1.5 L', 14000],
    ['Kompot 1 L', 15000], ['Ayron', 10000], ['Sharbat 1 L', 18000],
  ],
  Choy: [['Ko‘k choy (choynak)', 8000], ['Qora choy (choynak)', 8000], ['Limonli choy', 15000], ['Asal-limonli choy', 20000]],
  Taomlar: [['Osh', 35000], ['Qozon kabob', 60000], ['Lag‘mon', 30000], ['Manti (5 dona)', 30000], ['Norin', 35000], ['Somsa', 9000]],
  Shashlik: [['Shashlik qo‘y go‘shti', 18000], ['Shashlik mol go‘shti', 16000], ['Shashlik jigar', 14000], ['Lyulya kabob', 15000], ['Shashlik tovuq', 12000]],
  Salatlar: [['Achchiq-chuchuk', 15000], ['Sezar', 32000], ['Olivye', 25000], ['Toshkent salati', 30000], ['Vitaminli salat', 18000]],
  Non: [['Obi non', 4000], ['Patir', 8000]],
  Shirinlik: [['Meva assorti', 45000], ['Holva', 20000]],
};

export const ROOMS: [string, number, 'room' | 'open'][] = [
  ['1-xona', 12, 'room'], ['2-xona', 20, 'room'], ['3-xona', 25, 'room'],
  ['4-xona', 15, 'room'], ['5-xona', 8, 'room'], ['Ayvon', 30, 'open'],
];

export async function seed(opts: { ownerPassword?: string; quiet?: boolean } = {}) {
  await migrate();
  const exists = await query('SELECT 1 FROM users LIMIT 1');
  if (exists.length) {
    if (!opts.quiet) console.log('Ma’lumotlar allaqachon bor — seed o‘tkazib yuborildi');
    return;
  }
  await tx(async (db) => {
    const ownerPass = opts.ownerPassword || process.env.SEED_OWNER_PASSWORD || 'egasi123';
    await query(`INSERT INTO users (name, role, phone, password_hash) VALUES ('Egasi', 'owner', '+998900000001', $1)`, [await bcrypt.hash(ownerPass, 10)], db);
    await query(`INSERT INTO users (name, role, phone, password_hash) VALUES ('Administrator', 'admin', '+998900000002', $1)`, [await bcrypt.hash('admin123', 10)], db);
    for (const [name, pin] of [['Jasur', '1111'], ['Bekzod', '2222'], ['Sardor', '3333']]) {
      await query(`INSERT INTO users (name, role, pin_hash) VALUES ($1, 'waiter', $2)`, [name, await bcrypt.hash(pin, 10)], db);
    }
    let sort = 0;
    for (const [name, capacity, kind] of ROOMS) {
      await query(`INSERT INTO rooms (name, capacity, kind, sort) VALUES ($1,$2,$3,$4)`, [name, capacity, kind, sort++], db);
    }
    let csort = 0;
    for (const [cat, items] of Object.entries(MENU)) {
      const c = await query(`INSERT INTO categories (name, sort) VALUES ($1,$2) RETURNING id`, [cat, csort++], db);
      for (const [name, price] of items) {
        const p = await query(`INSERT INTO products (category_id, name, price) VALUES ($1,$2,$3) RETURNING id`, [c[0].id, name, price], db);
        await query(`INSERT INTO price_history (product_id, old_price, new_price) VALUES ($1, NULL, $2)`, [p[0].id, price], db);
      }
    }
  });
  if (!opts.quiet) {
    console.log('✓ Seed tayyor');
    console.log('  Egasi:         +998900000001 / egasi123');
    console.log('  Administrator: +998900000002 / admin123');
    console.log('  Ofitsiantlar:  Jasur 1111, Bekzod 2222, Sardor 3333');
    console.log('  Ishga tushirishdan oldin parol va PINlarni almashtiring!');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  seed()
    .then(() => pool.end())
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
