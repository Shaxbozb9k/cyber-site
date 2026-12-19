-- Язык, выбранный человеком в платёжном боте.
CREATE TABLE paybot_lang (
  tg_user_id INTEGER PRIMARY KEY,
  lang       TEXT NOT NULL
);
