import http from 'node:http';
import bcrypt from 'bcryptjs';
import { query } from './db.js';
import { createApp } from './app.js';
import { config } from './config.js';
import { migrate } from './migrate.js';
import { initRealtime } from './realtime.js';

/** Seed'dagi namunaviy parol/PIN hali almashtirilmagan bo'lsa — ogohlantirish */
async function warnDefaultPasswords() {
  const defaults: Record<string, string> = { '+998900000001': 'egasi123', '+998900000002': 'admin123' };
  const rows = await query(`SELECT name, phone, password_hash, pin_hash, role FROM users WHERE is_active`);
  const weak: string[] = [];
  for (const u of rows) {
    if (u.phone && defaults[u.phone] && u.password_hash && (await bcrypt.compare(defaults[u.phone], u.password_hash))) weak.push(u.name);
    if (u.role === 'waiter' && u.pin_hash) {
      for (const pin of ['1111', '2222', '3333', '0000', '1234']) if (await bcrypt.compare(pin, u.pin_hash)) weak.push(u.name);
    }
  }
  if (weak.length) {
    const msg = `⚠ Namunaviy yoki oddiy parol/PIN: ${[...new Set(weak)].join(', ')}. Xodimlar sahifasida almashtiring!`;
    if (config.isProd) console.error(msg);
    else console.warn(msg);
  }
}

async function main() {
  await migrate();
  await warnDefaultPasswords();
  const server = http.createServer(createApp());
  initRealtime(server);
  server.listen(config.port, () => console.log(`Choyxona API: http://localhost:${config.port}`));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
