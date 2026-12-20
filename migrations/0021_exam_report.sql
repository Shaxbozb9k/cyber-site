-- Балл, отчёт и его проверка: сертификат только после «Принять» в боте.
ALTER TABLE exam_attempts ADD COLUMN score INTEGER;
ALTER TABLE exam_attempts ADD COLUMN report TEXT NOT NULL DEFAULT '';
ALTER TABLE exam_attempts ADD COLUMN review TEXT;
ALTER TABLE certificates ADD COLUMN score INTEGER;
