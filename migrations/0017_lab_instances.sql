-- Запущенные веб-лаборатории: случайный адрес, личный флаг, срок жизни.
CREATE TABLE lab_instances (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  lab TEXT NOT NULL,
  flag TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX lab_instances_user ON lab_instances (user_id, lab);
