-- Уроки академии. Текст на каждом языке хранится отдельной строкой; в репозитории текстов нет.
CREATE TABLE lessons (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  slug       TEXT NOT NULL,
  lang       TEXT NOT NULL CHECK (lang IN ('ru', 'uz', 'en')),
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  published  INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (slug, lang)
);
