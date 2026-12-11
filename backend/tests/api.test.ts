import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { io as ioClient } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { initRealtime } from '../src/realtime.js';
import { seed } from '../src/seed.js';

const app = createApp();
let owner = '';
let admin = '';
let jasur = '';
let bekzod = '';
let rooms: Record<string, number> = {};
let products: Record<string, number> = {};

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

function tashkentDate(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(d);
}
const at = (date: string, hhmm: string) => `${date}T${hhmm}:00+05:00`;
const TOMORROW = tashkentDate(1);
const DAY2 = tashkentDate(2);

beforeAll(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await seed({ quiet: true });
  owner = (await request(app).post('/api/auth/login').send({ phone: '+998900000001', password: 'egasi123' })).body.token;
  admin = (await request(app).post('/api/auth/login').send({ phone: '900000002', password: 'admin123' })).body.token;
  const waiters = (await request(app).get('/api/auth/waiters')).body as { id: number; name: string }[];
  const id = (n: string) => waiters.find((w) => w.name === n)!.id;
  jasur = (await request(app).post('/api/auth/pin').send({ userId: id('Jasur'), pin: '1111' })).body.token;
  bekzod = (await request(app).post('/api/auth/pin').send({ userId: id('Bekzod'), pin: '2222' })).body.token;
  const r = await request(app).get('/api/rooms').set(auth(admin));
  rooms = Object.fromEntries(r.body.map((x: any) => [x.name, x.id]));
  const m = await request(app).get('/api/menu').set(auth(admin));
  for (const c of m.body) for (const p of c.products) products[p.name] = p.id;
});

afterAll(async () => {
  await pool.end();
});

describe('Kirish va rollar', () => {
  it('hamma rollar kira oladi, noto‘g‘ri PIN rad etiladi', async () => {
    expect(owner && admin && jasur && bekzod).toBeTruthy();
    const waiters = (await request(app).get('/api/auth/waiters')).body;
    const bad = await request(app).post('/api/auth/pin').send({ userId: waiters[0].id, pin: '9999' });
    expect(bad.status).toBe(401);
    expect((await request(app).get('/api/auth/me').set(auth(jasur))).body.role).toBe('waiter');
  });

  it('tokensiz va ruxsatsiz so‘rovlar to‘xtatiladi', async () => {
    expect((await request(app).get('/api/rooms')).status).toBe(401);
    const w = await request(app).post('/api/bookings').set(auth(jasur)).send({});
    expect(w.status).toBe(403);
    const a = await request(app).patch(`/api/menu/products/${products['Osh']}`).set(auth(admin)).send({ price: 1 });
    expect(a.status).toBe(403);
  });

  it('menyuda barcha suvlar bor', async () => {
    const m = (await request(app).get('/api/menu').set(auth(jasur))).body;
    const suvlar = m.find((c: any) => c.name === 'Suvlar').products.map((p: any) => p.name);
    expect(suvlar).toContain('Hydrolife 1 L');
    expect(suvlar).toContain('Bonaqua gazli 0.5 L');
    expect(suvlar.length).toBe(10);
  });
});

describe('Bron va bandlik', () => {
  let bookingId = 0;

  it('mos xonalar: sig‘imi kichiklari "too_small"', async () => {
    const r = await request(app).get('/api/rooms/availability').set(auth(admin)).query({ startsAt: at(TOMORROW, '19:00'), guests: 15 });
    expect(r.status).toBe(200);
    const by = Object.fromEntries(r.body.map((x: any) => [x.name, x]));
    expect(by['1-xona'].reason).toBe('too_small');
    expect(by['5-xona'].reason).toBe('too_small');
    expect(by['4-xona'].available).toBe(true);
    expect(r.body[0].name).toBe('4-xona'); // sig'imi eng yaqin xona birinchi
  });

  it('bron yaratiladi, ustma-ust bron rad etiladi, blok vaqtidan keyin ruxsat', async () => {
    const r = await request(app).post('/api/bookings').set(auth(admin)).send({
      roomId: rooms['4-xona'], customerName: 'Rustam', customerPhone: '90 123 45 67', startsAt: at(TOMORROW, '19:00'), guests: 15, deposit: 200000,
    });
    expect(r.status).toBe(201);
    expect(r.body.status).toBe('confirmed');
    expect(r.body.customerPhone).toBe('+998901234567');
    bookingId = r.body.id;

    const clash = await request(app).post('/api/bookings').set(auth(admin)).send({
      roomId: rooms['4-xona'], customerName: 'Boshqa', customerPhone: '901111111', startsAt: at(TOMORROW, '21:00'), guests: 6,
    });
    expect(clash.status).toBe(409);
    expect(clash.body.details.clashes[0].customerName).toBe('Rustam');

    // Davomiyligi noma'lum: 240 daqiqa blok — 23:00 dan keyin bo'sh
    const later = await request(app).post('/api/bookings').set(auth(admin)).send({
      roomId: rooms['4-xona'], customerName: 'Kechki', customerPhone: '902222222', startsAt: at(TOMORROW, '23:00'), guests: 6,
    });
    expect(later.status).toBe(201);
  });

  it('bir vaqtda ikkita bron yuborilsa — faqat bittasi o‘tadi', async () => {
    const send = (n: string) =>
      request(app).post('/api/bookings').set(auth(admin)).send({
        roomId: rooms['3-xona'], customerName: n, customerPhone: '90' + String(Math.random()).slice(2, 9), startsAt: at(DAY2, '19:00'), guests: 10,
      });
    const res = await Promise.all([send('Anvar'), send('Bobur'), send('Doniyor')]);
    expect(res.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it('bronlar taxtasi kun bo‘yicha qaytadi', async () => {
    const r = await request(app).get('/api/rooms/board').set(auth(jasur)).query({ date: TOMORROW });
    const room4 = r.body.find((x: any) => x.name === '4-xona');
    expect(room4.bookings.length).toBe(2);
  });

  it('bekor qilingan bron xonani bo‘shatadi', async () => {
    const b = await request(app).post('/api/bookings').set(auth(admin)).send({
      roomId: rooms['5-xona'], customerName: 'Qodirov', customerPhone: '903333333', startsAt: at(DAY2, '13:00'), guests: 4,
    });
    const c = await request(app).post(`/api/bookings/${b.body.id}/cancel`).set(auth(admin)).send({ reason: 'Mijoz qo‘ng‘iroq qildi' });
    expect(c.body.status).toBe('cancelled');
    const again = await request(app).post('/api/bookings').set(auth(admin)).send({
      roomId: rooms['5-xona'], customerName: 'Yangi', customerPhone: '904444444', startsAt: at(DAY2, '13:30'), guests: 4,
    });
    expect(again.status).toBe(201);
  });

  describe('Ovqat kelishish → daftar → hisob', () => {
    let walkIn = 0;

    it('kelishilgan ovqat narxi menyu narxi oshsa ham o‘zgarmaydi', async () => {
      const r1 = await request(app).put(`/api/bookings/${bookingId}/agreed-items`).set(auth(admin)).send({
        items: [{ productId: products['Osh'], qty: 15 }, { productId: products['Hydrolife 1 L'], qty: 5 }],
      });
      expect(r1.status).toBe(200);
      // Egasi oshning narxini oshirdi
      const up = await request(app).patch(`/api/menu/products/${products['Osh']}`).set(auth(owner)).send({ price: 40000 });
      expect(up.body.price).toBe(40000);
      // Admin ro'yxatga non qo'shib qayta saqladi
      const r2 = await request(app).put(`/api/bookings/${bookingId}/agreed-items`).set(auth(admin)).send({
        items: [{ productId: products['Osh'], qty: 15 }, { productId: products['Hydrolife 1 L'], qty: 5 }, { productId: products['Obi non'], qty: 4 }],
      });
      const osh = r2.body.items.find((i: any) => i.name === 'Osh');
      expect(osh.unitPrice).toBe(35000);
      const hist = await request(app).get(`/api/menu/products/${products['Osh']}/price-history`).set(auth(admin));
      expect(hist.body[0]).toMatchObject({ oldPrice: 35000, newPrice: 40000, changedBy: 'Egasi' });
    });

    it('qo‘shimcha faqat o‘tirish ochilgandan keyin', async () => {
      const r = await request(app).post(`/api/bookings/${bookingId}/items`).set(auth(jasur)).send({ productId: products['Patir'] });
      expect(r.status).toBe(409);
      const s = await request(app).post(`/api/bookings/${bookingId}/seat`).set(auth(jasur));
      expect(s.body.status).toBe('seated');
    });

    it('bir bosish ikki marta kelsa — bir marta yoziladi', async () => {
      const key = randomUUID();
      const a = await request(app).post(`/api/bookings/${bookingId}/items`).set(auth(jasur)).send({ productId: products['Hydrolife 1 L'], qty: 2, clientKey: key });
      const b = await request(app).post(`/api/bookings/${bookingId}/items`).set(auth(jasur)).send({ productId: products['Hydrolife 1 L'], qty: 2, clientKey: key });
      expect(a.status).toBe(201);
      expect(b.status).toBe(200);
      expect(b.body.duplicate).toBe(true);
      await request(app).post(`/api/bookings/${bookingId}/items`).set(auth(bekzod)).send({ productId: products['Obi non'], qty: 3, clientKey: randomUUID() });
      const items = (await request(app).get(`/api/bookings/${bookingId}`).set(auth(jasur))).body.items;
      expect(items.filter((i: any) => i.kind === 'extra').length).toBe(2);
    });

    it('o‘chirish qoidalari', async () => {
      const items = (await request(app).get(`/api/bookings/${bookingId}`).set(auth(jasur))).body.items;
      const bekzodNon = items.find((i: any) => i.createdBy === 'Bekzod');
      // Jasur Bekzodning qatorini o'chira olmaydi
      expect((await request(app).delete(`/api/bookings/${bookingId}/items/${bekzodNon.id}`).set(auth(jasur)).send({})).status).toBe(403);
      // Jasur o'zi xato bosganini o'chiradi
      const mistake = await request(app).post(`/api/bookings/${bookingId}/items`).set(auth(jasur)).send({ productId: products['Coca-Cola 1 L'] });
      expect((await request(app).delete(`/api/bookings/${bookingId}/items/${mistake.body.id}`).set(auth(jasur)).send({ reason: 'xato bosildi' })).status).toBe(200);
      // Admin boshqaning qatorini sababsiz o'chira olmaydi
      expect((await request(app).delete(`/api/bookings/${bookingId}/items/${bekzodNon.id}`).set(auth(admin)).send({})).status).toBe(400);
    });

    it('menyu narxi o‘zgargach, yangi qo‘shimcha yangi narxda, eskisi eski narxda', async () => {
      await request(app).patch(`/api/menu/products/${products['Hydrolife 1 L']}`).set(auth(owner)).send({ price: 7000 });
      await request(app).post(`/api/bookings/${bookingId}/items`).set(auth(jasur)).send({ productId: products['Hydrolife 1 L'], qty: 1 });
      const bill = (await request(app).get(`/api/bookings/${bookingId}/bill`).set(auth(admin))).body;
      const hydro = bill.lines.filter((l: any) => l.name === 'Hydrolife 1 L');
      expect(hydro.map((l: any) => [l.unitPrice, l.qty]).sort()).toEqual([[6000, 7], [7000, 1]]);
      // 15*35000 + 7*6000 + 1*7000 + 7*4000 (4 kelishilgan + 3 qo'shimcha non)
      expect(bill.subtotal).toBe(525000 + 42000 + 7000 + 28000);
      expect(bill.paid).toBe(200000);
      expect(bill.due).toBe(bill.total - 200000);
    });

    it('bo‘lim narxini foizga oshirish (yaxlitlab)', async () => {
      const menu = (await request(app).get('/api/menu').set(auth(owner))).body;
      const non = menu.find((c: any) => c.name === 'Non');
      const r = await request(app).post(`/api/menu/categories/${non.id}/price-change`).set(auth(owner)).send({ percent: 10, roundTo: 500 });
      expect(r.body.changed).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'Obi non', oldPrice: 4000, newPrice: 4500 }),
          expect.objectContaining({ name: 'Patir', oldPrice: 8000, newPrice: 9000 }),
        ]),
      );
    });

    it('xizmat haqi sozlamadan qo‘llanadi', async () => {
      await request(app).patch('/api/settings').set(auth(owner)).send({ service_fee_percent: 10 });
      const bill = (await request(app).get(`/api/bookings/${bookingId}/bill`).set(auth(admin))).body;
      expect(bill.serviceFee).toBe(Math.round(bill.subtotal * 0.1));
      await request(app).patch('/api/settings').set(auth(owner)).send({ service_fee_percent: 0 });
    });

    it('to‘lov: bo‘lib to‘lash, to‘liq to‘langach xona yopiladi', async () => {
      const bill = (await request(app).get(`/api/bookings/${bookingId}/bill`).set(auth(admin))).body;
      expect((await request(app).post(`/api/bookings/${bookingId}/payments`).set(auth(jasur)).send({ method: 'cash' })).status).toBe(403);
      const tooMuch = await request(app).post(`/api/bookings/${bookingId}/payments`).set(auth(admin)).send({ method: 'card', amount: bill.due + 1 });
      expect(tooMuch.status).toBe(400);
      const p1 = await request(app).post(`/api/bookings/${bookingId}/payments`).set(auth(admin)).send({ method: 'card', amount: 100000 });
      expect(p1.body.closed).toBe(false);
      const p2 = await request(app).post(`/api/bookings/${bookingId}/payments`).set(auth(admin)).send({ method: 'cash' });
      expect(p2.body.closed).toBe(true);
      expect(p2.body.bill.due).toBe(0);
      expect((await request(app).post(`/api/bookings/${bookingId}/items`).set(auth(jasur)).send({ productId: products['Patir'] })).status).toBe(409);
    });

    it('bronsiz kelgan mijoz (walk-in) — xona darhol ochiladi', async () => {
      const r = await request(app).post('/api/bookings').set(auth(admin)).send({
        roomId: rooms['2-xona'], customerName: 'Aliyev', customerPhone: '905555555', guests: 18, seatNow: true,
      });
      expect(r.status).toBe(201);
      expect(r.body.status).toBe('seated');
      walkIn = r.body.id;
      // O'tirgan xona hozirga bo'sh ko'rinmaydi
      const now = new Date(Date.now() + 10 * 60000).toISOString();
      const av = await request(app).get('/api/rooms/availability').set(auth(admin)).query({ startsAt: now, guests: 5 });
      expect(av.body.find((x: any) => x.name === '2-xona').reason).toBe('busy');
      await request(app).post(`/api/bookings/${walkIn}/items`).set(auth(jasur)).send({ productId: products['Osh'], qty: 2 });
      await request(app).post(`/api/bookings/${walkIn}/payments`).set(auth(admin)).send({ method: 'click_payme' });
    });

    it('kunlik hisobot: tushum, to‘lov turlari, xonalar, diqqat', async () => {
      const r = await request(app).get('/api/reports/daily').set(auth(admin));
      expect(r.status).toBe(200);
      expect(r.body.sessions).toBe(2);
      const methods = Object.fromEntries(r.body.byMethod.map((m: any) => [m.method, m.amount]));
      expect(methods.click_payme).toBe(80000);
      expect(methods.card).toBe(100000);
      const sumMethods = r.body.byMethod.reduce((s: number, m: any) => s + m.amount, 0);
      expect(sumMethods).toBe(r.body.revenue);
      expect(r.body.attention.deletedItems.count).toBe(1);
      expect(r.body.attention.priceChanges).toBeGreaterThanOrEqual(4);
      expect(r.body.attention.cancelledBookings).toBe(1);
      const yesterday = await request(app).get('/api/reports/daily').set(auth(admin)).query({ date: tashkentDate(-1) });
      expect(yesterday.status).toBe(403);
      expect((await request(app).get('/api/reports/daily').set(auth(owner)).query({ date: tashkentDate(-1) })).body.sessions).toBe(0);
    });

    it('tarix: kim, qachon, nima qildi', async () => {
      const del = (await request(app).get('/api/history').set(auth(admin)).query({ type: 'deleted' })).body;
      expect(del.some((h: any) => h.action === 'item.delete' && h.actorName === 'Jasur' && h.data.reason === 'xato bosildi')).toBe(true);
      const prices = (await request(app).get('/api/history').set(auth(owner)).query({ type: 'prices', q: 'Osh' })).body;
      expect(prices.some((h: any) => h.action === 'product.price' && h.data.oldPrice === 35000 && h.data.newPrice === 40000)).toBe(true);
      const forBooking = (await request(app).get('/api/history').set(auth(owner)).query({ bookingId: bookingId })).body;
      expect(forBooking.map((h: any) => h.action)).toEqual(expect.arrayContaining(['booking.create', 'booking.food_agreed', 'booking.seat', 'item.add', 'payment']));
    });
  });
});

describe('Mijoz sahifalari', () => {
  it('saytdan bron: faqat bo‘sh xonalar, so‘rov "pending" bo‘ladi', async () => {
    const av = await request(app).get('/api/public/availability').query({ startsAt: at(DAY2, '19:00'), guests: 10 });
    expect(av.status).toBe(200);
    expect(av.body.map((r: any) => r.name)).not.toContain('3-xona');
    expect(av.body[0]).not.toHaveProperty('clashes');
    const r = await request(app).post('/api/public/bookings').send({ name: 'Dilnoza', phone: '+998 97 111 22 33', startsAt: at(DAY2, '19:00'), guests: 10, roomId: av.body[0].roomId });
    expect(r.status).toBe(201);
    expect(r.body.status).toBe('pending');
    const confirm = await request(app).post(`/api/bookings/${r.body.id}/confirm`).set(auth(admin));
    expect(confirm.body.status).toBe('confirmed');
  });

  it('QR orqali hisob: token bilan ko‘rinadi, noto‘g‘ri token — 404', async () => {
    const b = await request(app).post('/api/bookings').set(auth(admin)).send({
      roomId: rooms['1-xona'], customerName: 'Karimov', customerPhone: '906666666', guests: 8, seatNow: true,
    });
    await request(app).post(`/api/bookings/${b.body.id}/items`).set(auth(jasur)).send({ productId: products['Somsa'], qty: 8 });
    const bill = await request(app).get(`/api/public/bill/${b.body.publicToken}`);
    expect(bill.status).toBe(200);
    expect(bill.body.total).toBe(72000);
    expect(bill.body).not.toHaveProperty('payments');
    expect((await request(app).get(`/api/public/bill/${randomUUID()}`)).status).toBe(404);
    expect((await request(app).get(`/api/public/bill/not-a-uuid`)).status).toBe(404);
  });
});

describe('Jonli yangilanish (Socket.IO)', () => {
  it('ofitsiant qo‘shsa — xonani ochib turgan boshqa xodim va mijoz darhol xabar oladi', async () => {
    const server = http.createServer(app);
    initRealtime(server);
    await new Promise<void>((r) => server.listen(0, r));
    const url = `http://localhost:${(server.address() as AddressInfo).port}`;
    const b = await request(app).post('/api/bookings').set(auth(admin)).send({
      roomId: rooms['Ayvon'], customerName: 'Socket', customerPhone: '907777777', guests: 5, seatNow: true,
    });
    const staff = ioClient(url, { auth: { token: bekzod }, transports: ['websocket'] });
    const guest = ioClient(url, { auth: { billToken: b.body.publicToken }, transports: ['websocket'] });
    await Promise.all([new Promise((r) => staff.on('connect', r)), new Promise((r) => guest.on('connect', r))]);
    staff.emit('booking:join', b.body.id);
    await new Promise((r) => setTimeout(r, 100));
    const gotStaff = new Promise<any>((r) => staff.on('items:changed', r));
    const gotGuest = new Promise<any>((r) => guest.on('bill:changed', r));
    await request(server).post(`/api/bookings/${b.body.id}/items`).set(auth(jasur)).send({ productId: products['Ayron'], qty: 2 });
    const [s, g] = await Promise.all([gotStaff, gotGuest]);
    expect(s).toMatchObject({ bookingId: b.body.id, by: 'Jasur' });
    expect(g.bookingId).toBe(b.body.id);
    staff.close();
    guest.close();
    await new Promise((r) => server.close(r));
  });
});

describe('Xavfsizlik', () => {
  const waiterId = async (n: string) => ((await request(app).get('/api/auth/waiters')).body as any[]).find((w) => w.name === n)!.id;

  it('PIN 5 marta xato — 15 daqiqa bloklanadi, to‘g‘ri PIN ham o‘tmaydi', async () => {
    const id = await waiterId('Sardor');
    for (let i = 0; i < 4; i++) expect((await request(app).post('/api/auth/pin').send({ userId: id, pin: '9999' })).status).toBe(401);
    expect((await request(app).post('/api/auth/pin').send({ userId: id, pin: '9999' })).status).toBe(429);
    const right = await request(app).post('/api/auth/pin').send({ userId: id, pin: '3333' });
    expect(right.status).toBe(429);
    const hist = (await request(app).get('/api/history').set(auth(owner)).query({ q: 'Sardor' })).body;
    expect(hist.some((h: any) => h.action === 'auth.locked')).toBe(true);
    // Egasi yangi PIN bersa — blok ochiladi
    await request(app).patch(`/api/users/${id}`).set(auth(owner)).send({ pin: '5826' });
    expect((await request(app).post('/api/auth/pin').send({ userId: id, pin: '5826' })).status).toBe(200);
  });

  it('oson PIN va qisqa parol qabul qilinmaydi', async () => {
    expect((await request(app).post('/api/users').set(auth(owner)).send({ name: 'Test', role: 'waiter', pin: '1234' })).status).toBe(400);
    expect((await request(app).post('/api/users').set(auth(owner)).send({ name: 'Test', role: 'admin', phone: '901112233', password: '123' })).status).toBe(400);
  });

  it('xodim o‘chirilsa yoki PINi almashtirilsa — eski tokeni darhol ishlamaydi', async () => {
    const id = await waiterId('Bekzod');
    const t = (await request(app).post('/api/auth/pin').send({ userId: id, pin: '2222' })).body.token;
    expect((await request(app).get('/api/auth/me').set(auth(t))).status).toBe(200);
    await request(app).patch(`/api/users/${id}`).set(auth(owner)).send({ pin: '7391' });
    expect((await request(app).get('/api/auth/me').set(auth(t))).status).toBe(401);
    const t2 = (await request(app).post('/api/auth/pin').send({ userId: id, pin: '7391' })).body.token;
    await request(app).patch(`/api/users/${id}`).set(auth(owner)).send({ isActive: false });
    expect((await request(app).get('/api/bookings/active').set(auth(t2))).status).toBe(401);
  });

  it('soxta yoki boshqa kalit bilan imzolangan token rad etiladi', async () => {
    const jwt = await import('jsonwebtoken');
    const fake = jwt.default.sign({ sub: 1, name: 'Egasi', role: 'owner', tv: 0 }, 'boshqa-kalit');
    expect((await request(app).get('/api/users').set(auth(fake))).status).toBe(401);
    const none = Buffer.from('{"alg":"none"}').toString('base64url') + '.' + Buffer.from('{"sub":1,"role":"owner"}').toString('base64url') + '.';
    expect((await request(app).get('/api/users').set(auth(none))).status).toBe(401);
  });

  it('egasi o‘zini o‘chira olmaydi', async () => {
    const me = (await request(app).get('/api/auth/me').set(auth(owner))).body;
    expect((await request(app).patch(`/api/users/${me.id}`).set(auth(owner)).send({ isActive: false })).status).toBe(400);
  });

  it('bitta telefondan 2 tadan ortiq kutilayotgan so‘rov yuborib bo‘lmaydi', async () => {
    const d = tashkentDate(5);
    const send = (roomName: string) => request(app).post('/api/public/bookings').send({ name: 'Spam', phone: '+998 99 000 00 01', startsAt: at(d, '12:00'), guests: 2, roomId: rooms[roomName] });
    expect((await send('1-xona')).status).toBe(201);
    expect((await send('2-xona')).status).toBe(201);
    expect((await send('3-xona')).status).toBe(400);
  });

  it('SQL in’ektsiya urinishlari zararsiz', async () => {
    const r = await request(app).get('/api/history').set(auth(owner)).query({ q: "' OR 1=1; DROP TABLE users; --" });
    expect(r.status).toBe(200);
    expect((await request(app).get('/api/auth/waiters')).status).toBe(200);
    expect((await request(app).get('/api/rooms/board').set(auth(admin)).query({ date: "2026-01-01' OR '1'='1" })).status).toBe(400);
  });

  it('socket: tokensiz yoki noto‘g‘ri QR bilan ulanib bo‘lmaydi', async () => {
    const server = http.createServer(app);
    initRealtime(server);
    await new Promise<void>((r) => server.listen(0, r));
    const url = `http://localhost:${(server.address() as AddressInfo).port}`;
    const tryConnect = (auth: object) =>
      new Promise<string>((res) => {
        const s = ioClient(url, { auth, transports: ['websocket'], reconnection: false });
        s.on('connect', () => (s.close(), res('ok')));
        s.on('connect_error', () => (s.close(), res('rad')));
      });
    expect(await tryConnect({})).toBe('rad');
    expect(await tryConnect({ token: 'soxta' })).toBe('rad');
    expect(await tryConnect({ billToken: randomUUID() })).toBe('rad');
    expect(await tryConnect({ token: owner })).toBe('ok');
    await new Promise((r) => server.close(r));
  });
});

describe('Tushunarli xatolar', () => {
  it('xato qaysi maydonda ekanini o‘zbekcha aytadi; o‘tgan vaqtga bron yo‘q', async () => {
    const base = { roomId: rooms['4-xona'], guests: 4, customerName: 'Ali', customerPhone: '+998 90 123 45 67', startsAt: at(tashkentDate(6), '19:00') };
    const phone = await request(app).post('/api/bookings').set(auth(admin)).send({ ...base, customerPhone: '+998 ' });
    expect(phone.status).toBe(400);
    expect(phone.body.error).toMatch(/^Telefon: raqam to‘liq emas/);
    const past = await request(app).post('/api/bookings').set(auth(admin)).send({ ...base, startsAt: at(tashkentDate(-30), '19:00') });
    expect(past.status).toBe(400);
    expect(past.body.error).toMatch(/O‘tgan vaqtga/);
    const note = await request(app).post('/api/bookings').set(auth(admin)).send({ ...base, note: 'a'.repeat(600) });
    expect(note.body.error).toMatch(/^Izoh:/);
  });
});
