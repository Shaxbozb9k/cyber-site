-- Уходы со страницы экзамена: после второго попытка закрывается.
ALTER TABLE exam_attempts ADD COLUMN leaves INTEGER NOT NULL DEFAULT 0;
