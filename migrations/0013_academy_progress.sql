-- Решённые задания академии: только верные ответы, по одному на задание. Ответ общий для всех языков урока.
CREATE TABLE academy_solved (
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson    TEXT NOT NULL,
  n         INTEGER NOT NULL,
  answer    TEXT NOT NULL,
  solved_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, lesson, n)
);
