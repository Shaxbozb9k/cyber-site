-- Экзамены и сертификаты. Сценарии экзаменов (вместе с ответами) лежат только в базе: репозиторий публичный.
CREATE TABLE exams (
  track      TEXT PRIMARY KEY,
  data       TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
-- Попытка: из seed считаются личные ответы и пароли; hosts — открытые в попытке учётки лаборатории.
CREATE TABLE exam_attempts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,
  track      TEXT NOT NULL,
  seed       TEXT NOT NULL,
  hosts      TEXT NOT NULL DEFAULT '[]',
  started_at INTEGER NOT NULL,
  ends_at    INTEGER NOT NULL,
  passed_at  INTEGER
);
CREATE INDEX exam_attempts_user ON exam_attempts (user_id, track);
CREATE TABLE exam_answers (
  attempt_id INTEGER NOT NULL,
  n          INTEGER NOT NULL,
  tries      INTEGER NOT NULL DEFAULT 0,
  solved_at  INTEGER,
  PRIMARY KEY (attempt_id, n)
);
CREATE TABLE certificates (
  id         TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL,
  attempt_id INTEGER NOT NULL UNIQUE,
  track      TEXT NOT NULL,
  name       TEXT NOT NULL,
  issued_at  INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX certificates_user ON certificates (user_id, track);
