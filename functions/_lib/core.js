// Общие функции для API входа: криптография, ответы, сессии, лимиты, письма.
// Файлы в папках с подчёркиванием Cloudflare Pages не превращает в адреса API.

const enc = new TextEncoder();

// Cloudflare Workers разрешает PBKDF2 не больше 100 000 итераций.
export const PBKDF2_ITER = 100000;
const SESSION_TTL = 14 * 24 * 3600;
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

// ---------- сессии ----------
const isHttps = (request) => new URL(request.url).protocol === "https:";
const cookieName = (request) => (isHttps(request) ? "__Host-sid" : "sid");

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
  return attrs.join("; ");
}

export async function createSession(env, request, userId) {
  const token = randomToken(32);
  const csrf = randomToken(24);
  const t = now();
  await env.DB.prepare(
    "INSERT INTO sessions (token_hash, user_id, csrf, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5)"
  ).bind(await sha256hex(token), userId, csrf, t, t + SESSION_TTL).run();
  return { csrf, cookie: sessionCookie(request, token, SESSION_TTL) };
}

export async function getSession(env, request) {
  const token = readCookie(request, cookieName(request));
  if (!token || token.length > 100) return null;
  const hash = await sha256hex(token);
  const row = await env.DB.prepare(
    `SELECT s.token_hash, s.csrf, u.id, u.email, u.email_verified
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?1 AND s.expires_at > ?2`
  ).bind(hash, now()).first();
  if (!row) return null;
  return {
    tokenHash: row.token_hash,
    csrf: row.csrf,
    user: { id: row.id, email: row.email, verified: row.email_verified === 1, admin: isAdmin(env, row) },
  };
}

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

// ---------- письма ----------
export const mailConfigured = (env) => !!(env.RESEND_API_KEY && env.MAIL_FROM) || env.DEV_MODE === "1";

const MAIL = {
  ru: {
    subject: "Подтвердите почту на CyberZen",
    body: (url) =>
      `Здравствуйте!\n\nЧтобы завершить регистрацию на CyberZen, откройте ссылку:\n${url}\n\n` +
      `Ссылка действует 24 часа. Если вы не регистрировались, просто проигнорируйте это письмо.`,
  },
  uz: {
    subject: "CyberZen’da pochtangizni tasdiqlang",
    body: (url) =>
      `Assalomu alaykum!\n\nCyberZen’da ro‘yxatdan o‘tishni yakunlash uchun havolani oching:\n${url}\n\n` +
      `Havola 24 soat amal qiladi. Agar ro‘yxatdan o‘tmagan bo‘lsangiz, bu xatni e’tiborsiz qoldiring.`,
  },
};

export async function sendVerifyMail(env, request, to, token, lang) {
  const base = (env.SITE_ORIGIN || new URL(request.url).origin).replace(/\/$/, "");
  const url = `${base}/verify.html?token=${encodeURIComponent(token)}`;
  const m = MAIL[lang === "uz" ? "uz" : "ru"];

  if (env.RESEND_API_KEY && env.MAIL_FROM) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject: m.subject, text: m.body(url) }),
    });
    return r.ok;
  }
  if (env.DEV_MODE === "1") {
    // Только для проверки на своём компьютере (файл .dev.vars). В бою DEV_MODE не задаётся.
    console.log(`[DEV MAIL] to=${to} link=${url}`);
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
  ]);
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
