import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';
const DEV_SECRET = 'dev-secret-almashtiring';

function jwtSecret() {
  const v = process.env.JWT_SECRET;
  if (!v) {
    if (isProd) throw new Error('JWT_SECRET berilmagan. Masalan: openssl rand -hex 32');
    return DEV_SECRET;
  }
  if (isProd && (v.length < 32 || /almashtir/i.test(v))) {
    throw new Error('JWT_SECRET juda qisqa yoki namunadagi qiymat. Kamida 32 belgili tasodifiy satr bering: openssl rand -hex 32');
  }
  return v;
}

export const config = {
  isProd,
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://choyxona:choyxona@localhost:5432/choyxona',
  jwtSecret: jwtSecret(),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '12h',
  timezone: process.env.APP_TZ ?? 'Asia/Tashkent',
  /** Frontend boshqa domendan ishlasa uning manzili. Bo'sh — faqat shu serverning o'zi (tavsiya etiladi). */
  corsOrigin: process.env.CORS_ORIGIN || false,
  /**
   * Server oldida nginx/Caddy turgan bo'lsa — 1. To'g'ridan-to'g'ri ishlasa — 0.
   * Noto'g'ri qo'yilsa, hujumchi X-Forwarded-For bilan o'zini boshqa IP qilib ko'rsatib, cheklovlarni chetlab o'tadi.
   */
  trustProxy: Number(process.env.TRUST_PROXY ?? 0),
  /** Ketma-ket nechta xato kirishdan keyin bloklanadi va necha daqiqaga */
  maxFailedLogins: 5,
  lockMinutes: 15,
};
