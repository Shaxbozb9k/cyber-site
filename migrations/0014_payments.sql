-- Оплаты подписки (Telegram Stars). charge_id выдаёт Telegram: повторное уведомление не продлевает срок дважды.
CREATE TABLE payments (
  charge_id  TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan       TEXT NOT NULL,
  stars      INTEGER NOT NULL,
  tg_user_id INTEGER NOT NULL,
  paid_at    INTEGER NOT NULL,
  until      INTEGER NOT NULL
);
CREATE INDEX payments_user ON payments (user_id, until);
