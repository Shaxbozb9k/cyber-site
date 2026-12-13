-- Контент сайта, сообщения и журнал безопасности. Всё, что правится из админ-панели.

CREATE TABLE posts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  slug       TEXT    NOT NULL UNIQUE,                       -- адрес /blog/<slug>
  title      TEXT    NOT NULL,
  tag        TEXT    NOT NULL CHECK (tag IN ('article', 'writeup')),
  summary    TEXT    NOT NULL,
  body       TEXT    NOT NULL,                              -- HTML; при показе проходит через белый список тегов
  post_date  TEXT    NOT NULL,                              -- ГГГГ-ММ-ДД
  published  INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_posts_date ON posts(post_date);

CREATE TABLE tips (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT    NOT NULL,
  body       TEXT    NOT NULL,
  title_uz   TEXT,                                          -- необязательный узбекский вариант
  body_uz    TEXT,
  sort       INTEGER NOT NULL DEFAULT 0,
  published  INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE pages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  slug       TEXT    NOT NULL UNIQUE,                       -- адрес /p/<slug>
  title      TEXT    NOT NULL,
  title_uz   TEXT,                                          -- название в меню на узбекском
  body       TEXT    NOT NULL,
  in_menu    INTEGER NOT NULL DEFAULT 0,
  sort       INTEGER NOT NULL DEFAULT 0,
  published  INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Настройки в виде ключ -> JSON. Сейчас один ключ: 'portfolio'.
CREATE TABLE settings (
  key        TEXT    PRIMARY KEY,
  value      TEXT    NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Сообщения из формы связи.
CREATE TABLE messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  email      TEXT    NOT NULL,
  body       TEXT    NOT NULL,
  created_at INTEGER NOT NULL,
  is_read    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_messages_created ON messages(created_at);

-- Журнал безопасности: входы, блокировки, 2FA, действия админа.
CREATE TABLE audit_log (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  ts     INTEGER NOT NULL,
  event  TEXT    NOT NULL,
  actor  TEXT,                                              -- почта, если известна
  ip     TEXT,
  detail TEXT
);
CREATE INDEX idx_audit_ts ON audit_log(ts);
