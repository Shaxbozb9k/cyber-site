-- Переводы контента (необязательные). Где перевода нет, сайт показывает русский текст.
ALTER TABLE posts ADD COLUMN title_en TEXT;
ALTER TABLE posts ADD COLUMN summary_en TEXT;
ALTER TABLE posts ADD COLUMN body_en TEXT;
ALTER TABLE posts ADD COLUMN title_uz TEXT;
ALTER TABLE posts ADD COLUMN summary_uz TEXT;
ALTER TABLE posts ADD COLUMN body_uz TEXT;
ALTER TABLE tips ADD COLUMN title_en TEXT;
ALTER TABLE tips ADD COLUMN body_en TEXT;
ALTER TABLE pages ADD COLUMN title_en TEXT;
ALTER TABLE pages ADD COLUMN body_en TEXT;
ALTER TABLE pages ADD COLUMN body_uz TEXT;
