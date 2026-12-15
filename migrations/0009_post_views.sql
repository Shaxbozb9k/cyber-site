-- Счётчик прочтений статей (этап M9). IP-адрес и браузер здесь НЕ хранятся.
-- post_views: итоговое число прочтений каждой статьи (по slug).
-- post_seen: защита от накрутки обновлением страницы. vid = обрезанный хеш (секрет + день + IP + браузер + slug),
-- по нему нельзя вернуться к человеку. Записи старше 2 дней удаляются при ежедневной сводке.
-- Считаются «уникальные за день»: тот же читатель на следующий день посчитается снова.
CREATE TABLE post_views (
  slug TEXT PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE post_seen (
  day TEXT NOT NULL,
  slug TEXT NOT NULL,
  vid TEXT NOT NULL,
  PRIMARY KEY (day, slug, vid)
) WITHOUT ROWID;
