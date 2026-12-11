-- Choyxona: boshlang'ich sxema
-- Pul miqdorlari butun so'mda (integer) saqlanadi.

CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  phone         TEXT UNIQUE,
  role          TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'waiter')),
  password_hash TEXT,
  pin_hash      TEXT,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE rooms (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  capacity   INTEGER NOT NULL CHECK (capacity > 0),
  kind       TEXT NOT NULL DEFAULT 'room' CHECK (kind IN ('room', 'open')),
  sort       INTEGER NOT NULL DEFAULT 0,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE categories (
  id    SERIAL PRIMARY KEY,
  name  TEXT NOT NULL UNIQUE,
  sort  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE products (
  id           SERIAL PRIMARY KEY,
  category_id  INTEGER NOT NULL REFERENCES categories(id),
  name         TEXT NOT NULL UNIQUE,
  price        INTEGER NOT NULL CHECK (price >= 0),
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE price_history (
  id          SERIAL PRIMARY KEY,
  product_id  INTEGER NOT NULL REFERENCES products(id),
  old_price   INTEGER,
  new_price   INTEGER NOT NULL,
  changed_by  INTEGER REFERENCES users(id),
  changed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX price_history_product_idx ON price_history (product_id, changed_at DESC);

CREATE TABLE customers (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  phone       TEXT NOT NULL UNIQUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Bron = bitta o'tirish. Holatlar:
--   pending   — mijoz saytdan so'rov yubordi, admin tasdiqlashi kerak
--   confirmed — bron tasdiqlangan
--   seated    — mijozlar keldi, xona daftari ochiq
--   closed    — hisob to'landi, xona bo'shadi
--   cancelled — bekor qilindi
CREATE TABLE bookings (
  id              SERIAL PRIMARY KEY,
  room_id         INTEGER NOT NULL REFERENCES rooms(id),
  customer_id     INTEGER NOT NULL REFERENCES customers(id),
  starts_at       TIMESTAMPTZ NOT NULL,
  est_minutes     INTEGER CHECK (est_minutes IS NULL OR est_minutes > 0),
  guests          INTEGER NOT NULL CHECK (guests > 0),
  deposit         INTEGER NOT NULL DEFAULT 0 CHECK (deposit >= 0),
  note            TEXT,
  status          TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'seated', 'closed', 'cancelled')),
  source          TEXT NOT NULL DEFAULT 'admin' CHECK (source IN ('admin', 'online', 'walk_in')),
  food_agreed_at  TIMESTAMPTZ,
  seated_at       TIMESTAMPTZ,
  closed_at       TIMESTAMPTZ,
  cancel_reason   TEXT,
  public_token    UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  created_by      INTEGER REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX bookings_room_time_idx ON bookings (room_id, starts_at);
CREATE INDEX bookings_status_idx ON bookings (status);

-- Daftar qatorlari. Narx va nom yozilgan paytdagi holatida muhrlanadi.
--   agreed — ertalab telefonda kelishilgan
--   extra  — o'tirish davomida qo'shilgan
CREATE TABLE order_items (
  id             SERIAL PRIMARY KEY,
  booking_id     INTEGER NOT NULL REFERENCES bookings(id),
  product_id     INTEGER NOT NULL REFERENCES products(id),
  name           TEXT NOT NULL,
  unit_price     INTEGER NOT NULL CHECK (unit_price >= 0),
  qty            INTEGER NOT NULL CHECK (qty > 0),
  kind           TEXT NOT NULL CHECK (kind IN ('agreed', 'extra')),
  client_key     UUID,
  created_by     INTEGER REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at     TIMESTAMPTZ,
  deleted_by     INTEGER REFERENCES users(id),
  delete_reason  TEXT
);
CREATE INDEX order_items_booking_idx ON order_items (booking_id);
-- Bir xil bosish ikki marta kelib qolsa (internet uzilib qayta yuborilsa) — ikkinchisi yozilmaydi
CREATE UNIQUE INDEX order_items_client_key_idx ON order_items (booking_id, client_key) WHERE client_key IS NOT NULL;

CREATE TABLE payments (
  id          SERIAL PRIMARY KEY,
  booking_id  INTEGER NOT NULL REFERENCES bookings(id),
  amount      INTEGER NOT NULL CHECK (amount > 0),
  method      TEXT NOT NULL CHECK (method IN ('cash', 'card', 'click_payme')),
  kind        TEXT NOT NULL CHECK (kind IN ('deposit', 'final')),
  created_by  INTEGER REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX payments_booking_idx ON payments (booking_id);

CREATE TABLE settings (
  key    TEXT PRIMARY KEY,
  value  JSONB NOT NULL
);
INSERT INTO settings (key, value) VALUES
  ('block_minutes', '240'),            -- davomiyligi noma'lum bron xonani necha daqiqa band qiladi
  ('service_fee_percent', '0'),        -- xizmat haqi, %
  ('waiter_delete_minutes', '5');      -- ofitsiant o'z yozganini necha daqiqa ichida o'chira oladi

-- Tarix: kim, qachon, nima qildi
CREATE TABLE audit_log (
  id          BIGSERIAL PRIMARY KEY,
  actor_id    INTEGER REFERENCES users(id),
  action      TEXT NOT NULL,
  entity      TEXT NOT NULL,
  entity_id   INTEGER,
  data        JSONB NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_time_idx ON audit_log (created_at DESC);
CREATE INDEX audit_log_entity_idx ON audit_log (entity, entity_id);
