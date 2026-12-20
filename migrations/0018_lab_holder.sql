-- Метка браузера, который первым открыл лабораторию: в другом браузере ссылка не работает.
ALTER TABLE lab_instances ADD COLUMN holder TEXT;
