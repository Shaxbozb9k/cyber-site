-- Вес вопроса: сумма баллов по сданным ответам вместо количества * фиксированной цены.
ALTER TABLE exam_answers ADD COLUMN value INTEGER NOT NULL DEFAULT 0;
