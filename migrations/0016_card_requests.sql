-- Заявки об оплате переводом на карту. Доступ появляется только после подтверждения владельцем.
CREATE TABLE card_requests (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan       TEXT NOT NULL,
  method     TEXT NOT NULL,
  amount     TEXT NOT NULL,
  last4      TEXT NOT NULL,
  paid_note  TEXT NOT NULL,
  status     TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  decided_at INTEGER
);
CREATE INDEX card_requests_user ON card_requests (user_id, id);
