-- Двухфакторная защита (TOTP) для администратора.
-- totp_secret хранится зашифрованным (AES-GCM, ключ TOTP_KEY из секретов Cloudflare), не открытым текстом.
ALTER TABLE users ADD COLUMN totp_secret TEXT;
ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0;
-- Номер последнего принятого 30-секундного шага: тот же код нельзя использовать дважды.
ALTER TABLE users ADD COLUMN totp_last_step INTEGER NOT NULL DEFAULT 0;

-- 1 после ввода второго фактора в этой сессии.
ALTER TABLE sessions ADD COLUMN mfa_ok INTEGER NOT NULL DEFAULT 0;

-- Резервные коды: хранятся только хеши, каждый код одноразовый.
CREATE TABLE recovery_codes (
  code_hash TEXT    PRIMARY KEY,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX idx_recovery_user ON recovery_codes(user_id);
