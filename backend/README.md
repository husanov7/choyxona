# Choyxona — backend

Bron → ertalab ovqat kelishish → xona daftari → qo‘shimchalar → hisob. Tarix va kunlik hisobot bilan.

**Texnologiyalar:** Node.js 20+, Express, TypeScript, PostgreSQL (`pg`, oddiy SQL migratsiyalar), Socket.IO, JWT, Zod 4.

## Ishga tushirish

Docker bilan butun loyihani (backend + frontend) ishga tushirish — asosiy `README.md` da.

### Kompyuterda
```bash
cp .env.example .env          # DATABASE_URL va JWT_SECRET ni to‘g‘rilang
npm install
npm run seed                  # jadvallar + xonalar + menyu + xodimlar
npm run dev
```

### Testlar
Alohida `choyxona_test` bazasi kerak (testlar uni har safar tozalaydi):
```bash
createdb choyxona_test
npm test
```

## Boshlang‘ich kirish ma’lumotlari (seed)
| Rol | Kirish |
|---|---|
| Egasi | `+998900000001` / `SEED_OWNER_PASSWORD` (berilmasa `egasi123`) |
| Administrator | `+998900000002` / `admin123` |
| Ofitsiantlar | Jasur `1111`, Bekzod `2222`, Sardor `3333` |

Ishga tushirishdan oldin parol va PINlarni almashtiring (`PATCH /api/users/:id`).

## Rollar
- **Egasi** — hammasi: menyu va narxlar, xonalar, xodimlar, sozlamalar, istalgan kun hisoboti va tarixi.
- **Administrator** — bron, ovqat kelishish, to‘lov, bugungi hisobot va tarix.
- **Ofitsiant** — PIN bilan kiradi, xona daftariga qo‘shadi, o‘zi yozganini 5 daqiqa ichida o‘chiradi.
- **Mijoz** — ro‘yxatdan o‘tmaydi: saytdan bron so‘rovi, stoldagi QR orqali hisob.

## Asosiy qoidalar
- **Bandlik.** Bron xonani `boshlanish + davomiylik` oralig‘ida band qiladi. Davomiylik aytilmasa — sozlamadagi `block_minutes` (240). Mijozlar o‘tirgan xona hisob yopilmaguncha bo‘sh ko‘rinmaydi.
- **Bir xona — bir bron.** Saqlashda xona qatori qulflanadi, bir vaqtda kelgan ikki so‘rovdan faqat bittasi o‘tadi.
- **Narx muhrlanadi.** Har bir qatorga yozilgan paytdagi narx saqlanadi. Menyu narxi o‘zgarsa, oldin yozilganlar o‘zgarmaydi. Ertalab kelishilgan ovqat — kelishilgan narxda qoladi.
- **Ikki marta yozilmaydi.** Ofitsiant har bosishda `clientKey` (UUID) yuboradi — internet uzilib qayta yuborilsa ham bitta qator.
- **Hech narsa izsiz o‘chmaydi.** O‘chirilgan qator belgilanadi va tarixga tushadi.
- **To‘lov.** Zakalat ham to‘lov sifatida yoziladi. Qoldiq to‘liq to‘lansa — hisob yopiladi, xona bo‘shaydi.

## API
Barcha xodim so‘rovlari: `Authorization: Bearer <token>`.

| Metod | Manzil | Kim | Nima |
|---|---|---|---|
| POST | `/api/auth/login` | — | Egasi/admin: telefon + parol |
| GET | `/api/auth/waiters` | — | PIN ekrani uchun ofitsiantlar |
| POST | `/api/auth/pin` | — | Ofitsiant: `userId` + `pin` |
| GET | `/api/rooms` | xodim | Xonalar |
| GET | `/api/rooms/board?date=` | xodim | Bronlar taxtasi (kun bo‘yicha) |
| GET | `/api/rooms/availability?startsAt=&guests=&minutes=` | admin | Mos xonalar, sababi bilan |
| GET | `/api/bookings?date=` | admin | Kunlik bronlar |
| GET | `/api/bookings/calls?date=` | admin | Ertalabki qo‘ng‘iroqlar ro‘yxati |
| GET | `/api/bookings/active` | xodim | Hozir o‘tirgan xonalar |
| POST | `/api/bookings` | admin | Bron (`seatNow: true` — bronsiz kelganlar) |
| PATCH | `/api/bookings/:id` | admin | Vaqt/xona/odam sonini o‘zgartirish |
| POST | `/api/bookings/:id/confirm` | admin | Saytdan kelgan so‘rovni tasdiqlash |
| POST | `/api/bookings/:id/cancel` | admin | Bekor qilish (`reason`) |
| POST | `/api/bookings/:id/seat` | xodim | Mijozlar keldi — daftar ochiladi |
| PUT | `/api/bookings/:id/agreed-items` | admin | Ertalab kelishilgan ovqatlar |
| POST | `/api/bookings/:id/items` | xodim | Qo‘shimcha (`productId`, `qty`, `clientKey`) |
| DELETE | `/api/bookings/:id/items/:itemId` | xodim | O‘chirish (`reason`) |
| GET | `/api/bookings/:id` | xodim | Bron + daftar qatorlari |
| GET | `/api/bookings/:id/bill` | xodim | Hisob |
| POST | `/api/bookings/:id/payments` | admin | To‘lov (`method`, ixtiyoriy `amount`) |
| GET | `/api/menu` | xodim | Menyu bo‘limlar bilan |
| GET | `/api/menu/favorites` | xodim | Eng ko‘p qo‘shiladiganlar (30 kun) |
| POST/PATCH | `/api/menu/products[/:id]` | egasi | Mahsulot, narx |
| POST | `/api/menu/categories/:id/price-change` | egasi | Bo‘limga % (`percent`, `roundTo`) |
| GET | `/api/menu/products/:id/price-history` | admin | Narx tarixi |
| GET | `/api/reports/daily?date=` | admin* | Kunlik hisobot |
| GET | `/api/history?date=&type=&q=&bookingId=` | admin* | Tarix (`type`: all, deleted, prices, bookings, payments, items) |
| GET/PATCH | `/api/settings` | admin / egasi | Blok vaqti, xizmat haqi %, o‘chirish oynasi |
| GET/POST/PATCH | `/api/users` | egasi | Xodimlar |
| GET | `/api/public/menu` | mijoz | Menyu |
| GET | `/api/public/availability?startsAt=&guests=` | mijoz | Bo‘sh xonalar |
| POST | `/api/public/bookings` | mijoz | Bron so‘rovi (`pending`) |
| GET | `/api/public/bill/:token` | mijoz | QR orqali hisob |
| POST | `/api/public/bill/:token/call-waiter` | mijoz | Ofitsiantni chaqirish |

\* Administrator — faqat bugungi kun.

## Jonli yangilanish (Socket.IO)
```js
const s = io(URL, { auth: { token } });          // xodim
s.emit('booking:join', bookingId);                // xona daftarini ochganda
s.on('items:changed', ...)                        // kimdir qo‘shdi/o‘chirdi
s.on('board:changed', ...)                        // bronlar taxtasi o‘zgardi
s.on('booking:requested', ...)                    // saytdan yangi so‘rov
s.on('waiter:called', ...)                        // mijoz ofitsiantni chaqirdi

const g = io(URL, { auth: { billToken } });       // mijoz (QR)
g.on('bill:changed', ...)
```

## Tuzilma
```
migrations/001_init.sql   jadvallar
src/services/bookings.ts  bandlik, hisob-kitob
src/routes/*              API
src/realtime.ts           Socket.IO
src/seed.ts               xonalar, menyu (43 mahsulot), xodimlar
tests/api.test.ts         haqiqiy PostgreSQL ustida 30 ta test
```
