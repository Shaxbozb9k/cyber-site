-- Анкета при регистрации: ФИО, дата рождения, страна и город, никнейм, согласие с правилами.
-- У уже существующих пользователей поля остаются пустыми (NULL).
ALTER TABLE users ADD COLUMN first_name TEXT;
ALTER TABLE users ADD COLUMN last_name  TEXT;
ALTER TABLE users ADD COLUMN middle_name TEXT;          -- отчество, необязательное
ALTER TABLE users ADD COLUMN birth_date TEXT;           -- YYYY-MM-DD
ALTER TABLE users ADD COLUMN country    TEXT;
ALTER TABLE users ADD COLUMN city       TEXT;
ALTER TABLE users ADD COLUMN username   TEXT;           -- всегда в нижнем регистре
ALTER TABLE users ADD COLUMN terms_at   INTEGER;        -- unix-время согласия с правилами
-- Никнейм уникален; у старых пользователей он пустой, а NULL уникальный индекс не считает повтором.
CREATE UNIQUE INDEX idx_users_username ON users(username);
