-- Parol/PIN ni taxmin qilib topishdan himoya: ketma-ket xatolardan keyin vaqtincha bloklash
ALTER TABLE users ADD COLUMN failed_logins INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN locked_until TIMESTAMPTZ;
-- Parol/PIN almashtirilganda eski tokenlar ishlamay qolishi uchun
ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0;

-- Mijoz telefoni bo'yicha kutilayotgan saytdan so'rovlarni tez sanash
CREATE INDEX bookings_customer_status_idx ON bookings (customer_id, status);
