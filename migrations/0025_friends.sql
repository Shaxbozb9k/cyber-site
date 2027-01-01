-- Друзья и вызовы в приложении CyberZen. Наружу идёт только никнейм; очки видны, если человек сам включил рейтинг.
-- 1 = принимаю заявки от всех.
ALTER TABLE users ADD COLUMN friends_open INTEGER NOT NULL DEFAULT 1;

-- Одна строка на пару, a < b. accepted_at пусто: это ещё заявка.
-- state заявки: 0 видна получателю; 1 отклонена или отправитель заблокирован (отправитель об этом не знает);
-- 2 то же, но отправитель её отозвал; 3 пришла при закрытом приёме, получатель её не видит.
CREATE TABLE friends (
  a           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  b           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_id     INTEGER NOT NULL,
  state       INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  accepted_at INTEGER,
  PRIMARY KEY (a, b),
  CHECK (a < b)
);
CREATE INDEX idx_friends_b ON friends(b);

CREATE TABLE blocks (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, blocked_id)
);

-- Вызов: кто за days дней решит больше заданий. Счёт не хранится, он считается по academy_solved.
-- starts_at и ends_at пусты, пока вызов не принят.
CREATE TABLE duels (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  days       INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  starts_at  INTEGER,
  ends_at    INTEGER
);
CREATE INDEX idx_duels_from ON duels(from_id);
CREATE INDEX idx_duels_to ON duels(to_id);
