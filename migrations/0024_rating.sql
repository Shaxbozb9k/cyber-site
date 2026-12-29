-- Рейтинг Академии: 1 = человек сам включил участие, и другие вошедшие видят его никнейм и очки. По умолчанию выключено.
ALTER TABLE users ADD COLUMN rating INTEGER NOT NULL DEFAULT 0;
