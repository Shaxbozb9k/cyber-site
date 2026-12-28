// Общие функции для API входа: криптография, ответы, сессии, лимиты, письма.
// Файлы в папках с подчёркиванием Cloudflare Pages не превращает в адреса API.

import { deviceOf, placeOf } from "./device.js";
import { fmtTime, maskEmail, maskIp, ownerAlertsOn, sendOwner, tgEscape } from "./telegram.js";

const enc = new TextEncoder();

// Cloudflare Workers разрешает PBKDF2 не больше 100 000 итераций.
export const PBKDF2_ITER = 100000;
const SESSION_TTL = 14 * 24 * 3600;
const ADMIN_SESSION_TTL = 24 * 3600; // у админа прав больше, поэтому вход живёт сутки
const VERIFY_TTL = 24 * 3600;

// ---------- байты и токены ----------
export const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
export const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function randomToken(bytes = 32) {
  return b64(crypto.getRandomValues(new Uint8Array(bytes)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256hex(s) {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return new Uint8Array(bits);
}

// Сравнение без раннего выхода: время не зависит от того, где различие.
export function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

// Соль для несуществующей почты: вход делает ту же работу, что и для настоящей.
const DUMMY_SALT = new Uint8Array(16);

// ---------- ответы ----------
export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extra,
    },
  });
}

export const fail = (error, status = 400, extra = {}) => json({ ok: false, error }, status, extra);

// Для изменяющих запросов: тот же сайт (Origin) и JSON. Вместе с SameSite=Strict это защита от CSRF.
export function checkPost(request) {
  const origin = request.headers.get("Origin");
  if (!origin || origin !== new URL(request.url).origin) return fail("bad_origin", 403);
  const ct = request.headers.get("Content-Type") || "";
  if (!ct.toLowerCase().startsWith("application/json")) return fail("bad_type", 415);
  return null;
}

export async function readJson(request, maxBytes = 4096) {
  const text = await request.text();
  if (text.length > maxBytes) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

export const clientIp = (request) => request.headers.get("CF-Connecting-IP") || "local";
export const now = () => Math.floor(Date.now() / 1000);

// ---------- проверка данных ----------
export function cleanEmail(v) {
  if (typeof v !== "string") return null;
  const e = v.trim().toLowerCase();
  if (e.length < 5 || e.length > 254) return null;
  if (!/^[^\s@<>"',;:\\]+@[^\s@<>"',;:\\]+\.[^\s@<>"',;:\\]{2,}$/.test(e)) return null;
  return e;
}

export function passwordProblem(pw, email) {
  if (typeof pw !== "string") return "pw_type";
  if (pw.length < 12) return "pw_short";
  if (pw.length > 128) return "pw_long";
  if (pw.toLowerCase() === email) return "pw_email";
  return null;
}

// ---------- лимиты попыток ----------
// Возвращает true, если попытка разрешена. Счётчик увеличивается одним запросом.
export async function allow(env, key, limit, windowSec) {
  const t = now();
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (key, count, reset_at) VALUES (?1, 1, ?2)
     ON CONFLICT(key) DO UPDATE SET
       count    = CASE WHEN reset_at <= ?3 THEN 1 ELSE count + 1 END,
       reset_at = CASE WHEN reset_at <= ?3 THEN ?2 ELSE reset_at END
     RETURNING count`
  ).bind(key, t + windowSec, t).first();
  return row.count <= limit;
}

// Несколько лимитов по очереди: после первого отказа следующие счётчики не растут. Порядок: адрес, пара «адрес + почта»,
// общий по почте. Так заблокированные запросы одного адреса не расходуют чужой или общий лимит и не запирают владельца.
export async function allowAll(env, rules) {
  for (const [key, limit, windowSec] of rules) {
    if (!(await allow(env, key, limit, windowSec))) return false;
  }
  return true;
}

// ---------- сессии ----------
const isHttps = (request) => new URL(request.url).protocol === "https:";
// Вход общий для сайта и поддомена academy.: на этих адресах кука выдаётся на весь домен.
// Префикс __Host- не допускает Domain, поэтому там имя с __Secure-.
export const SHARED_DOMAIN = "cyberzen.uz";
const isShared = (request) => {
  const { protocol, hostname } = new URL(request.url);
  return protocol === "https:" && (hostname === SHARED_DOMAIN || hostname === `academy.${SHARED_DOMAIN}`);
};
const cookieName = (request) => (isShared(request) ? "__Secure-sid" : isHttps(request) ? "__Host-sid" : "sid");

function readCookie(request, name) {
  const raw = request.headers.get("Cookie") || "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

export function sessionCookie(request, token, maxAge) {
  const attrs = [`${cookieName(request)}=${token}`, "Path=/", "HttpOnly", "SameSite=Strict", `Max-Age=${maxAge}`];
  if (isHttps(request)) attrs.push("Secure");
  if (isShared(request)) attrs.push(`Domain=${SHARED_DOMAIN}`);
  return attrs.join("; ");
}

export async function createSession(env, request, userId, admin = false) {
  const ttl = admin ? ADMIN_SESSION_TTL : SESSION_TTL;
  const token = randomToken(32);
  const csrf = randomToken(24);
  const t = now();
  const row = [await sha256hex(token), userId, csrf, t, t + ttl];
  const { country, city } = placeOf(request);
  await withDeviceColumns((has) => has
    ? env.DB.prepare("INSERT INTO sessions (token_hash, user_id, csrf, created_at, expires_at, device, country, city) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)")
      .bind(...row, deviceOf(request), country, city).run()
    : env.DB.prepare("INSERT INTO sessions (token_hash, user_id, csrf, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(...row).run());
  return { csrf, cookie: sessionCookie(request, token, ttl) };
}

// Колонки device, country и city появляются с миграцией 0023. Пока её нет, входы работают как раньше, просто без названия и места.
export async function withDeviceColumns(run) {
  try {
    return await run(true);
  } catch (e) {
    if (/\b(device|country|city)\b/.test(String(e && e.message))) return run(false);
    throw e;
  }
}

// Колонка users.blocked_at появляется с миграцией 0006. Пока миграция не применена, запрос выполняется без неё:
// блокировок просто нет, а сайт работает как раньше. Так порядок «сначала деплой, потом миграция» ничего не ломает.
export async function withBlockedColumn(run) {
  try {
    return await run(true);
  } catch (e) {
    if (/blocked_at/.test(String(e && e.message))) return run(false);
    throw e;
  }
}

export async function getSession(env, request) {
  const token = readCookie(request, cookieName(request));
  if (!token || token.length > 100) return null;
  const hash = await sha256hex(token);
  // Заблокированный владельцем пользователь сессию не получает: ни старую, ни новую.
  const row = await withBlockedColumn((has) => env.DB.prepare(
    `SELECT s.token_hash, s.csrf, s.mfa_ok, s.created_at, u.id, u.email, u.email_verified, u.totp_enabled,
            (SELECT value FROM settings WHERE key = 'mfa_tg') AS mfa_tg
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?1 AND s.expires_at > ?2${has ? " AND u.blocked_at IS NULL" : ""}`
  ).bind(hash, now()).first());
  if (!row) return null;
  const admin = isAdmin(env, row);
  // Срок админа проверяется и здесь: сессии, выданные раньше на 14 дней, тоже живут не дольше суток.
  if (admin && row.created_at + ADMIN_SESSION_TTL <= now()) return null;
  return {
    tokenHash: row.token_hash,
    csrf: row.csrf,
    user: { id: row.id, email: row.email, verified: row.email_verified === 1, admin, mfa: mfaState(admin, row), totp: row.totp_enabled === 1, tg: row.mfa_tg === "1" },
  };
}

// Включён ли Telegram как способ второго шага. Сбой чтения даёт false: тогда админ видит только способ «приложение».
export async function tgFactorOn(env) {
  try {
    const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'mfa_tg'").first();
    return !!r && r.value === "1";
  } catch {
    return false;
  }
}

// Состояние второго шага. У обычных посетителей его нет ("none").
// Админ: "enroll" — ни один способ ещё не включён, "required" — надо подтвердить вход, "ok" — подтверждено в этой сессии.
// Способов два: приложение-аутентификатор (users.totp_enabled) и Telegram (settings.mfa_tg = '1'). Достаточно любого.
export function mfaState(admin, row) {
  if (!admin) return "none";
  if (row.totp_enabled !== 1 && row.mfa_tg !== "1") return "enroll";
  return row.mfa_ok === 1 ? "ok" : "required";
}

// Для админских запросов: нужна сессия, роль админа и пройденный второй шаг.
// Изменяющие запросы дополнительно проверяют токен X-CSRF. Возвращает {s} или {res} с готовым отказом.
export async function requireAdmin(env, request, { needMfa = true } = {}) {
  const s = await getSession(env, request);
  if (!s) return { res: fail("auth", 401) };
  if (!s.user.admin) return { res: fail("forbidden", 403) };
  if (needMfa && s.user.mfa !== "ok") return { res: fail("mfa", 403) };
  if (request.method !== "GET" && request.headers.get("X-CSRF") !== s.csrf) return { res: fail("bad_csrf", 403) };
  return { s };
}

// ---------- TOTP (RFC 6238): коды из приложения-аутентификатора ----------
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32(bytes) {
  let bits = 0, val = 0, out = "";
  for (const b of bytes) {
    val = (val << 8) | b;
    bits += 8;
    while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; }
    val &= (1 << bits) - 1;
  }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}

export async function hotp(secret, counter) {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setBigUint64(0, BigInt(counter));
  const key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, buf));
  const o = mac[19] & 15;
  const n = ((mac[o] & 0x7f) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
  return String(n % 1000000).padStart(6, "0");
}

// Проверяет шесть цифр с запасом ±1 шаг на разницу часов. Возвращает номер принятого шага или null.
// Шаги не больше lastStep отклоняются: один и тот же код не сработает дважды.
export async function checkTotp(secret, code, lastStep) {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return null;
  const step = Math.floor(Date.now() / 30000);
  let hit = null;
  for (const d of [-1, 0, 1]) {
    const s = step + d;
    const expected = await hotp(secret, s);
    if (safeEqual(enc.encode(expected), enc.encode(code)) && s > lastStep) hit = s;
  }
  return hit;
}

// ---------- шифрование секрета TOTP в базе ----------
export const mfaConfigured = (env) => {
  try { return !!env.TOTP_KEY && unb64(env.TOTP_KEY).length === 32; } catch { return false; }
};
const aesKey = (env) => crypto.subtle.importKey("raw", unb64(env.TOTP_KEY), "AES-GCM", false, ["encrypt", "decrypt"]);

export async function sealSecret(env, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(env), bytes));
  return b64(iv) + "." + b64(ct);
}

export async function openSecret(env, sealed) {
  const [iv, ct] = sealed.split(".");
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await aesKey(env), unb64(ct)));
}

// Резервные коды вида xxxxx-xxxxx (без похожих символов). В базе только SHA-256.
export function newRecoveryCode() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const pick = () => {
    for (;;) { const b = crypto.getRandomValues(new Uint8Array(1))[0]; if (b < 248) return alphabet[b % 31]; }
  };
  const part = () => Array.from({ length: 5 }, pick).join("");
  return `${part()}-${part()}`;
}
export const normalizeRecovery = (s) => String(s).trim().toLowerCase();
// Хеш с «перцем» из секрета TOTP_KEY: одной утечки базы не хватит, чтобы подобрать коды.
export const recoveryHash = (env, code) => sha256hex(`${env.TOTP_KEY}:recovery:${normalizeRecovery(code)}`);

// Админ — только подтверждённая почта, совпадающая с секретом ADMIN_EMAIL. Роль нигде не хранится.
export function isAdmin(env, row) {
  const admin = (env.ADMIN_EMAIL || "").trim().toLowerCase();
  return !!admin && row.email_verified === 1 && row.email === admin;
}

// ---------- токены из писем ----------
export async function newVerifyToken(env, userId) {
  const token = randomToken(32);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM email_tokens WHERE user_id = ?1 AND purpose = 'verify'").bind(userId),
    env.DB.prepare("INSERT INTO email_tokens (token_hash, user_id, purpose, expires_at) VALUES (?1, ?2, 'verify', ?3)")
      .bind(await sha256hex(token), userId, now() + VERIFY_TTL),
  ]);
  return token;
}

// Токен сброса пароля: одноразовый, живёт час. Новый запрос отменяет прежние ссылки.
export const RESET_TTL = 3600;
export async function newResetToken(env, userId) {
  const token = randomToken(32);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM email_tokens WHERE user_id = ?1 AND purpose = 'reset'").bind(userId),
    env.DB.prepare("INSERT INTO email_tokens (token_hash, user_id, purpose, expires_at) VALUES (?1, ?2, 'reset', ?3)")
      .bind(await sha256hex(token), userId, now() + RESET_TTL),
  ]);
  return token;
}

// ---------- письма ----------
export const mailConfigured = (env) => !!(env.RESEND_API_KEY && env.MAIL_FROM) || env.DEV_MODE === "1";

const MAIL = {
  ru: {
    subject: "Подтвердите почту на CyberZen",
    body: (url) =>
      `Здравствуйте!\n\nЧтобы завершить регистрацию на CyberZen, откройте ссылку:\n${url}\n\n` +
      `Ссылка действует 24 часа. Если вы не регистрировались, просто проигнорируйте это письмо.`,
  },
  en: {
    subject: "Confirm your email on CyberZen",
    body: (url) =>
      `Hello!\n\nTo finish signing up on CyberZen, open this link:\n${url}\n\n` +
      `The link works for 24 hours. If you did not sign up, just ignore this email.`,
  },
  uz: {
    subject: "CyberZen’da poçtangizni tasdiqlang",
    body: (url) =>
      `Assalomu alaykum!\n\nCyberZen’da röyxatdan ötişni yakunlaş uçun havolani oçing:\n${url}\n\n` +
      `Havola 24 soat amal qiladi. Agar röyxatdan ötmagan bölsangiz, bu xatga etibor bermang.`,
  },
};

// Письма ведут на основной адрес из настроек. Исключение: запрос с поддомена academy. того же сайта.
export const siteBase = (env, request) => {
  const here = new URL(request.url);
  const main = (env.SITE_ORIGIN || here.origin).replace(/\/$/, "");
  return here.host === `academy.${new URL(main).host}` ? here.origin : main;
};

export async function sendVerifyMail(env, request, to, token, lang) {
  const url = `${siteBase(env, request)}/verify.html?token=${encodeURIComponent(token)}`;
  const m = MAIL[lang] || MAIL.ru;
  return sendMail(env, to, m.subject, m.body(url), url);
}

const MAIL_RESET = {
  ru: {
    subject: "Сброс пароля на CyberZen",
    body: (url) =>
      `Здравствуйте!\n\nКто-то запросил сброс пароля для вашего аккаунта на CyberZen. Чтобы задать новый пароль, откройте ссылку:\n${url}\n\n` +
      `Ссылка одноразовая и действует 1 час. Если вы не запрашивали сброс, просто проигнорируйте это письмо: пароль останется прежним.`,
  },
  en: {
    subject: "Password reset on CyberZen",
    body: (url) =>
      `Hello!\n\nSomeone asked to reset the password of your CyberZen account. To set a new password, open this link:\n${url}\n\n` +
      `The link works once and for 1 hour. If you did not ask for this, ignore the email: your password stays the same.`,
  },
  uz: {
    subject: "CyberZen’da parolni tiklaş",
    body: (url) =>
      `Assalomu alaykum!\n\nKimdir CyberZen akkauntingiz parolini tiklaşni söradi. Yangi parol örnatiş uçun havolani oçing:\n${url}\n\n` +
      `Havola bir martalik va 1 soat amal qiladi. Agar siz söramagan bölsangiz, bu xatga etibor bermang: parol özgarmaydi.`,
  },
};
const MAIL_CHANGED = {
  ru: {
    subject: "Пароль на CyberZen изменён",
    body:
      "Здравствуйте!\n\nПароль вашего аккаунта на CyberZen был только что изменён, все остальные входы закрыты.\n\n" +
      "Если это сделали не вы, срочно запросите сброс пароля на странице входа и проверьте почту.",
  },
  en: {
    subject: "Your CyberZen password was changed",
    body:
      "Hello!\n\nThe password of your CyberZen account has just been changed and all other sessions were closed.\n\n" +
      "If it wasn’t you, request a password reset on the login page right away and check your email.",
  },
  uz: {
    subject: "CyberZen paroli özgartirildi",
    body:
      "Assalomu alaykum!\n\nCyberZen akkauntingiz paroli hozirgina özgartirildi, boşqa barça kirişlar yopildi.\n\n" +
      "Agar buni siz qilmagan bölsangiz, darhol kiriş sahifasida parolni tiklaşni söräng va poçtangizni tekşiring.",
  },
};

export async function sendResetMail(env, request, to, token, lang) {
  const url = `${siteBase(env, request)}/reset?token=${encodeURIComponent(token)}`;
  const m = MAIL_RESET[lang] || MAIL_RESET.ru;
  return sendMail(env, to, m.subject, m.body(url), url);
}

export async function sendPasswordChangedMail(env, to, lang) {
  const m = MAIL_CHANGED[lang] || MAIL_CHANGED.ru;
  return sendMail(env, to, m.subject, m.body, null);
}

// Общая отправка письма. Ссылка (если есть) выводится в лог только в режиме DEV_MODE на своём компьютере.
async function sendMail(env, to, subject, text, devLink) {
  if (env.RESEND_API_KEY && env.MAIL_FROM) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      // Лишние пробелы и кавычки вокруг значения секрета: частая причина ошибки «Invalid from».
      body: JSON.stringify({ from: String(env.MAIL_FROM).trim().replace(/^["']|["']$/g, ""), to: [to], subject, text }),
    });
    if (!r.ok) {
      // В лог идёт только статус и ответ Resend (адрес получателя и ключ не выводятся).
      let detail = "";
      try { detail = (await r.text()).slice(0, 300); } catch (_) { /* пусто */ }
      console.error(`resend failed: ${r.status} ${detail}`);
    }
    return r.ok;
  }
  if (env.DEV_MODE === "1") {
    // Только для проверки на своём компьютере (файл .dev.vars). В бою DEV_MODE не задаётся.
    console.log(`[DEV MAIL] to=${to} subject=${subject} link=${devLink || "-"}`);
    return true;
  }
  return false;
}

// Удаление просроченных записей. Вызывается при входе, дёшево.
export async function cleanup(env) {
  const t = now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?1").bind(t),
    env.DB.prepare("DELETE FROM email_tokens WHERE expires_at <= ?1").bind(t),
    env.DB.prepare("DELETE FROM rate_limits WHERE reset_at <= ?1").bind(t),
    env.DB.prepare("DELETE FROM audit_log WHERE ts <= ?1").bind(t - 90 * 24 * 3600), // журнал хранится 90 дней
  ]);
}

// События, о которых бот пишет владельцу сразу. Обычные входы и регистрации сюда не входят.
const ALERTS = {
  "login.blocked": "вход заблокирован: слишком много попыток",
  "signup.blocked": "регистрация заблокирована: слишком много попыток",
  "reset.blocked": "сброс пароля заблокирован: слишком много попыток",
  "mfa.blocked": "проверка кода 2FA заблокирована: слишком много попыток",
  "mfa.fail": "неверный код 2FA",
  "login.ok.admin": "вход администратора (пароль принят, дальше проверка 2FA)",
  "login.blocked_user": "попытка входа заблокированного пользователя (пароль верный)",
  "login.locked": "попытка входа админа при закрытом входе (пароль верный)",
  "mfa.tg.enabled": "включено подтверждение входа через Telegram",
  "mfa.tg.disabled": "ВЫКЛЮЧЕНО подтверждение входа через Telegram",
  "mfa.totp.disabled": "ВЫКЛЮЧЕНА защита приложением-аутентификатором",
  "mfa.recovery.new": "выпущены новые резервные коды 2FA",
  "mfa.enabled": "включена защита приложением-аутентификатором",
};
const FAIL_SERIES = 5;   // столько неудачных входов с одного IP ...
const FAIL_WINDOW = 600; // ... за 10 минут считаются подозрительной серией

// Уведомление владельцу в Telegram. Почта и IP показываются только с маской. Не больше 20 уведомлений в час.
async function alertOwner(env, request, event, actor) {
  if (!ownerAlertsOn(env)) return;
  let what = ALERTS[event];
  const ip = request ? clientIp(request) : null;
  if (event === "login.fail" && ip) {
    // Серия считается уже после записи текущей попытки: уведомляем ровно на пятой, а не на каждой следующей.
    const r = await env.DB.prepare("SELECT count(*) AS n FROM audit_log WHERE event = 'login.fail' AND ip = ?1 AND ts > ?2")
      .bind(ip, now() - FAIL_WINDOW).first();
    if (r && r.n === FAIL_SERIES) what = `${FAIL_SERIES} неудачных входов с одного IP за 10 минут`;
  }
  if (!what) return;
  if (!(await allow(env, "tg:notify", 20, 3600))) return;
  await sendOwner(env,
    `<b>Подозрительное событие</b>\n${tgEscape(what)}\nПочта: ${tgEscape(maskEmail(actor))}\nIP: ${tgEscape(maskIp(ip))}\nВремя: ${fmtTime(now())} (Ташкент)`);
}

// Запись в журнал безопасности. Сбой журнала (и уведомления) никогда не должен ломать основной запрос.
export async function audit(env, request, event, actor = null, detail = null) {
  try {
    await env.DB.prepare("INSERT INTO audit_log (ts, event, actor, ip, detail) VALUES (?1, ?2, ?3, ?4, ?5)")
      .bind(now(), event, actor, request ? clientIp(request) : null, detail === null ? null : String(detail).slice(0, 300))
      .run();
    await alertOwner(env, request, event, actor);
  } catch (_) { /* ignore */ }
}

export async function passwordRecord(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, PBKDF2_ITER);
  return { salt: b64(salt), hash: b64(hash), iter: PBKDF2_ITER };
}

export async function checkPassword(password, row) {
  const salt = row ? unb64(row.pw_salt) : DUMMY_SALT;
  const iter = row ? row.pw_iter : PBKDF2_ITER;
  const got = await derive(password, salt, iter);
  return row ? safeEqual(got, unb64(row.pw_hash)) : false;
}
