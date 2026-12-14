-- Подтверждение входа администратора через Telegram (этап M8).
-- Одна строка = один запрос «подтверди вход»: сайт показывает число, бот присылает кнопки с числами.
-- Строка живёт 2 минуты; старые удаляются при следующем запросе (cleanup() не трогаем: до применения миграции вход обязан работать).
CREATE TABLE tg_challenges (
  id           TEXT    PRIMARY KEY,                 -- случайный идентификатор (16 hex), он же в кнопках бота
  session_hash TEXT    NOT NULL,                    -- sessions.token_hash сессии, которую подтверждаем
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  answer       INTEGER NOT NULL,                    -- верное число (10..99)
  status       TEXT    NOT NULL DEFAULT 'pending',  -- pending | approved | denied | expired
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL,
  msg_id       INTEGER                              -- id сообщения в Telegram: чтобы заменить кнопки итогом
);
CREATE INDEX idx_tgch_session ON tg_challenges(session_hash, created_at);
