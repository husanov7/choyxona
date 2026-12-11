// Yuklama testi: server ishlab turganda  B=http://localhost:4000 node tests/load.mjs  (npm i -D autocannon)
import autocannon from 'autocannon';
import { randomUUID } from 'node:crypto';
import { io } from 'socket.io-client';

const B = process.env.B ?? 'http://localhost:4200';
const j = async (path, method = 'GET', body, token) => {
  const r = await fetch(B + '/api' + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return r.json();
};

const admin = (await j('/auth/login', 'POST', { phone: '+998900000002', password: 'admin123' })).token;
const waiters = await j('/auth/waiters');
const waiter = (await j('/auth/pin', 'POST', { userId: waiters.find((w) => w.name === 'Jasur').id, pin: '1111' })).token;
const rooms = await j('/rooms', 'GET', null, admin);
const menu = (await j('/menu', 'GET', null, admin)).flatMap((c) => c.products);
const bookings = [];
for (const r of rooms) {
  const b = await j('/bookings', 'POST', { roomId: r.id, customerName: 'Load ' + r.name, customerPhone: '90' + (1000000 + r.id), guests: Math.min(r.capacity, 8), seatNow: true }, admin);
  bookings.push(b);
  for (let i = 0; i < 20; i++) await j(`/bookings/${b.id}/items`, 'POST', { productId: menu[i % menu.length].id, qty: 2 }, waiter);
}
console.log(`Tayyor: ${bookings.length} ta ochiq xona, har birida 20 qator\n`);

const results = [];
async function run(name, opts) {
  const r = await autocannon({ url: B, connections: 200, duration: 8, ...opts });
  const row = {
    name,
    'so‘rov/s': Math.round(r.requests.average),
    'o‘rtacha ms': Math.round(r.latency.average),
    'p99 ms': r.latency.p99,
    xato: r.errors + r.timeouts + (r.non2xx ?? 0),
    jami: r.requests.total,
    kodlar: JSON.stringify(r.statusCodeStats),
  };
  results.push(row);
  console.log(row);
}

const tok = bookings.map((b) => b.publicToken);
let k = 0;
await run('Mijoz QR hisobi (200 kishi)', { requests: [{ method: 'GET', setupRequest: (req) => ({ ...req, path: `/api/public/bill/${tok[k++ % tok.length]}` }) }] });
await run('Xona daftarini ochish (xodim)', { requests: [{ method: 'GET', setupRequest: (req) => ({ ...req, path: `/api/bookings/${bookings[k++ % bookings.length].id}` }) }], headers: { authorization: 'Bearer ' + waiter } });
await run('Bronlar taxtasi', { path: '/api/rooms/board?date=' + new Date().toISOString().slice(0, 10), headers: { authorization: 'Bearer ' + admin } });
await run('Mijoz: bo‘sh xonalarni ko‘rish', { path: `/api/public/availability?startsAt=${encodeURIComponent(new Date(Date.now() + 86400000).toISOString())}&guests=6` });
await run('Daftarga qo‘shish (yozish)', {
  headers: { authorization: 'Bearer ' + waiter, 'content-type': 'application/json' },
  requests: [{ method: 'POST', setupRequest: (req) => ({ ...req, path: `/api/bookings/${bookings[k++ % bookings.length].id}/items`, body: JSON.stringify({ productId: menu[k % menu.length].id, qty: 1, clientKey: randomUUID() }) }) }],
});

// 200 ta jonli ulanish: bitta qo'shish hammaga qancha vaqtda yetib boradi
const socks = [];
const b0 = bookings[0];
await Promise.all(
  Array.from({ length: 200 }, (_, i) =>
    new Promise((res, rej) => {
      const s = io(B, { auth: i % 2 ? { token: waiter } : { billToken: b0.publicToken }, transports: ['websocket'], forceNew: true });
      s.on('connect', () => (i % 2 && s.emit('booking:join', b0.id), res()));
      s.on('connect_error', rej);
      socks.push(s);
    }),
  ),
);
await new Promise((r) => setTimeout(r, 300));
const t0 = Date.now();
const got = Promise.all(socks.map((s, i) => new Promise((res) => s.once(i % 2 ? 'items:changed' : 'bill:changed', () => res(Date.now() - t0)))));
await j(`/bookings/${b0.id}/items`, 'POST', { productId: menu[0].id, qty: 1 }, waiter);
const lat = (await Promise.race([got, new Promise((r) => setTimeout(() => r([-1]), 5000))])).sort((a, b) => a - b);
console.log({ name: '200 ta jonli ulanishga xabar', 'hammasi oldi': lat.length, 'eng sekin ms': lat[lat.length - 1], 'o‘rtacha ms': Math.round(lat.reduce((a, b) => a + b) / lat.length) });
socks.forEach((s) => s.close());

// Hisob to'g'riligi yuklamadan keyin: dublikat yo'qmi
const bill = await j(`/bookings/${b0.id}/bill`, 'GET', null, admin);
console.log('\nYuklamadan keyin 1-xona hisobi:', bill.lines.reduce((s, l) => s + l.qty, 0), 'dona,', bill.total, 'so‘m');
process.exit(0);
