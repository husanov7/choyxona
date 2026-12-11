# Choyxona

Bron → ertalab ovqat kelishish → xona daftari → qo‘shimchalar → hisob. Tarix va kunlik hisobot bilan.

```
backend/    Node.js + Express + TypeScript + PostgreSQL + Socket.IO   (batafsil: backend/README.md)
frontend/   React + Vite + TypeScript + lucide-react
```

## Tez ishga tushirish (Docker)
```bash
cp .env.example .env        # DB_PASSWORD, JWT_SECRET (openssl rand -hex 32), SEED_OWNER_PASSWORD ni yozing
docker compose up -d --build
docker compose exec app node dist/seed.js
```
Brauzerda: **http://localhost:4000**

## Kompyuterda (dasturlash uchun)
PostgreSQL o‘rnatilgan bo‘lishi kerak.
```bash
# 1-terminal: backend
cd backend
cp .env.example .env
npm install
npm run seed
npm run dev            # http://localhost:4000

# 2-terminal: frontend
cd frontend
npm install
npm run dev            # http://localhost:5173  (API so‘rovlari 4000 ga yo‘naltiriladi)
```

## Sahifalar
| Manzil | Kim uchun | Nima |
|---|---|---|
| `/kirish` | xodimlar | Admin — telefon + parol, ofitsiant — ism + PIN |
| `/admin` | admin, egasi | Bronlar taxtasi (qaysi xona qachon band) |
| `/admin/bron/yangi` | admin | Yangi bron, mos xonalar o‘zi chiqadi |
| `/admin/ovqat` | admin | Ertalabki qo‘ng‘iroqlar, ovqat kelishish |
| `/admin/daftar/:id` | admin | Xona daftari (banner daftar), QR |
| `/admin/hisob/:id` | admin | Hisob, to‘lov, chek |
| `/admin/menyu` | egasi | Narxlar, bo‘limga %, narx tarixi |
| `/admin/hisobot` | admin*, egasi | Kunlik hisobot, Excel’ga yuklash |
| `/admin/tarix` | admin*, egasi | Kim, qachon, nima qildi |
| `/admin/xodimlar`, `/admin/sozlamalar` | egasi | Xodimlar, parol/PIN, sozlamalar |
| `/ofitsiant` | ofitsiant | Telefonda: xonalar → daftar, qidiruv, tez tugmalar |
| `/bron` | mijoz | Onlayn bron so‘rovi |
| `/hisob/:token` | mijoz | Stoldagi QR orqali hisob, ofitsiantni chaqirish |

\* administrator faqat bugungi kunni ko‘radi.

## Boshlang‘ich kirish (seed) — ishga tushirishdan oldin almashtiring
- Egasi: `+998900000001` / `egasi123`
- Administrator: `+998900000002` / `admin123`
- Ofitsiantlar: Jasur `1111`, Bekzod `2222`, Sardor `3333`

## Ofitsiantlar telefoni
Telefon va kompyuter bitta Wi-Fi’da bo‘lsa, telefonda `http://<kompyuter-IP>:4000` ni oching (masalan `http://192.168.1.10:4000`) va “Bosh ekranga qo‘shish” qiling.

## Xavfsizlik
- Parol/PIN 5 marta xato kiritilsa — hisob 15 daqiqaga bloklanadi (tarixga yoziladi). Egasi yangi PIN bersa — darhol ochiladi.
- Xodim o‘chirilsa, roli o‘zgarsa yoki paroli/PINi almashtirilsa — eski tokeni 10 soniya ichida ishlamay qoladi.
- Oson PIN (1111, 1234…) va 8 belgidan qisqa parol qabul qilinmaydi. Server ishga tushganda namunaviy parollar haqida ogohlantiradi.
- `production` rejimida zaif yoki bo‘sh `JWT_SECRET` bilan server ishga tushmaydi.
- Barcha SQL so‘rovlar parametrli. Bron saqlash tranzaksiyada, xona qatori qulflanadi.
- Mijoz: bitta telefondan 2 tadan ortiq kutilayotgan so‘rov yo‘q; IP bo‘yicha cheklov; QR hisob yopilgandan 24 soat keyin ko‘rinmaydi.
- Socket.IO ulanishi tekshiruvdan o‘tmasa — rad etiladi. Xavfsizlik sarlavhalari (CSP va boshqalar) — helmet.
- Internetga chiqarishda albatta HTTPS (Caddy yoki nginx) orqali, `TRUST_PROXY=1` bilan.

## Tezlik (2 yadroli serverda o‘lchangan)
200 ta ulanish to‘xtovsiz so‘rov yuborganda — 0 xato:
| Amal | so‘rov/soniya | o‘rtacha |
|---|---|---|
| Mijoz QR hisobi | ~1 100 | 180 ms |
| Xona daftarini ochish | ~1 300 | 150 ms |
| Bronlar taxtasi | ~3 600 | 55 ms |
| Daftarga qo‘shish | ~640 | 310 ms |
| 200 ta jonli ulanishga xabar | — | 13 ms ichida hammasiga |

## Testlar
```bash
cd backend && createdb choyxona_test && npm test     # 30 ta test (8 tasi xavfsizlik), haqiqiy PostgreSQL ustida
```
