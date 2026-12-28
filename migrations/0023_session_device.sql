-- Откуда выполнен вход: чтобы человек узнал свои входы в списке «Активные сеансы».
-- device: короткое имя («Chrome, Windows»), полная строка браузера не хранится. country (код) и city: примерно, по IP.
-- Сам IP сюда не пишется. Данные исчезают вместе с записью сессии. У входов, выполненных раньше, поля пустые.
ALTER TABLE sessions ADD COLUMN device TEXT;
ALTER TABLE sessions ADD COLUMN country TEXT;
ALTER TABLE sessions ADD COLUMN city TEXT;
