-- Схема базы D1 для входа и регистрации. Применяется командой:
--   npx wrangler d1 migrations apply cyberzen --local    (проверка на своём компьютере)
--   npx wrangler d1 migrations apply cyberzen --remote   (боевая база)

CREATE TABLE users (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  email          TEXT    NOT NULL UNIQUE,      -- всегда в нижнем регистре
  pw_hash        TEXT    NOT NULL,             -- PBKDF2-SHA256, base64
  pw_salt        TEXT    NOT NULL,             -- уникальная соль, base64
  pw_iter        INTEGER NOT NULL,             -- число итераций (чтобы позже усилить)
  email_verified INTEGER NOT NULL DEFAULT 0,   -- 1 после перехода по ссылке из письма
  created_at     INTEGER NOT NULL              -- unix-время, секунды
);

-- В базе лежит только SHA-256 от токена. Сам токен есть лишь в cookie у человека.
CREATE TABLE sessions (
  token_hash TEXT    PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf       TEXT    NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

-- Одноразовые токены из писем (подтверждение почты).
CREATE TABLE email_tokens (
  token_hash TEXT    PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose    TEXT    NOT NULL,                 -- 'verify'
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_email_tokens_user ON email_tokens(user_id);

-- Счётчики попыток: ключ вида 'login:ip:1.2.3.4'.
CREATE TABLE rate_limits (
  key      TEXT    PRIMARY KEY,
  count    INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
