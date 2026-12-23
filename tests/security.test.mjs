// Регресс-тесты защиты: настоящие обработчики API и миграции, база — SQLite в памяти. Сети нет.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { onRequestPost as login } from "../functions/api/login.js";
import { onRequestPost as signup } from "../functions/api/signup.js";
import { onRequestPost as verify } from "../functions/api/verify.js";
import { onRequestPost as resend } from "../functions/api/resend.js";
import { onRequestPost as forgot } from "../functions/api/forgot.js";
import { onRequestPost as reset } from "../functions/api/reset.js";
import { onRequestPost as changePassword } from "../functions/api/password.js";
import { onRequestPost as newCodes } from "../functions/api/mfa/recovery/new.js";
import { recoveryHash, sealSecret } from "../functions/_lib/core.js";
import { onRequestPost as contact } from "../functions/api/contact.js";
import { onRequestGet as account } from "../functions/api/account.js";
import { onRequestGet as profile } from "../functions/api/profile.js";
import { onRequestGet as me } from "../functions/api/me.js";
import { onRequest as admin } from "../functions/api/admin/[[path]].js";
import { portfolioPage, postPage } from "../functions/_lib/pages.js";

const ORIGIN = "http://localhost";
const MIGRATIONS = new URL("../migrations/", import.meta.url);
const OWNER_PW = "owner passphrase 123";
const OTHER_PW = "stranger passphrase 456";

// Мини-замена D1: ровно те методы, которыми пользуется код.
function d1() {
  const db = new DatabaseSync(":memory:");
  for (const f of readdirSync(MIGRATIONS).filter((n) => n.endsWith(".sql")).sort()) db.exec(readFileSync(new URL(f, MIGRATIONS), "utf8"));
  const prepare = (sql, args = []) => {
    const stmt = () => db.prepare(sql.replace(/\?(\d+)/g, "$$p$1"));
    const params = () => {
      const used = [...new Set([...sql.matchAll(/\?(\d+)/g)].map((m) => Number(m[1])))];
      return used.length ? [Object.fromEntries(used.map((n) => [`$p${n}`, args[n - 1]]))] : [];
    };
    return {
      bind: (...a) => prepare(sql, a),
      first: async () => stmt().get(...params()) ?? null,
      all: async () => ({ results: stmt().all(...params()) }),
      run: async () => {
        const r = stmt().run(...params());
        return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
      },
    };
  };
  return {
    prepare,
    batch: async (list) => {
      const out = [];
      for (const s of list) out.push(await s.run());
      return out;
    },
    one: (sql, ...a) => db.prepare(sql).get(...a),
  };
}

// Окружение с перехватом писем: в DEV_MODE ссылка выводится в console.log.
function setup(t) {
  const mails = [];
  t.mock.method(console, "log", (line) => {
    const m = /^\[DEV MAIL\] to=(\S+) .*link=(\S+)$/.exec(String(line));
    if (m) mails.push({ to: m[1], link: m[2] });
  });
  const env = { DB: d1(), DEV_MODE: "1" };
  const call = async (handler, body, ip = "10.0.0.1") => {
    const jobs = [];
    const request = new Request(`${ORIGIN}/api/x`, {
      method: "POST",
      headers: { Origin: ORIGIN, "Content-Type": "application/json", "CF-Connecting-IP": ip },
      body: JSON.stringify(body),
    });
    const res = await handler({ request, env, waitUntil: (p) => jobs.push(p) });
    await Promise.all(jobs);
    return { status: res.status, body: await res.json(), cookie: res.headers.get("Set-Cookie") };
  };
  const lastToken = (to) => {
    const m = mails.filter((x) => x.to === to && x.link !== "-").at(-1);
    return m && new URL(m.link).searchParams.get("token");
  };
  return { env, call, mails, lastToken };
}

const form = (email, password, username) => ({
  email, password, password2: password, username, first_name: "Иван", last_name: "Петров",
  birth_date: "1990-01-01", country: "Узбекистан", city: "Ташкент", terms: true,
});
const verified = (env, email) => env.DB.one("SELECT email_verified AS v FROM users WHERE email = ?", email).v;

// Регистрация и подтверждение почты её владельцем.
async function makeUser(s, email) {
  assert.equal((await s.call(signup, form(email, OWNER_PW, "owner_nick"), "10.9.9.9")).status, 202);
  assert.equal((await s.call(verify, { token: s.lastToken(email), password: OWNER_PW }, "10.9.9.9")).status, 200);
}

// ---------- 1. нельзя запереть чужой вход ----------
test("вход: перебор с чужого адреса не закрывает вход владельцу", async (t) => {
  const s = setup(t);
  await makeUser(s, "owner@example.com");
  const statuses = [];
  for (let i = 0; i < 60; i++) statuses.push((await s.call(login, { email: "owner@example.com", password: "wrong" }, "6.6.6.6")).status);
  assert.equal(statuses.filter((x) => x === 401).length, 10, "с одного адреса по одной почте только 10 попыток");
  assert.equal(statuses.at(-1), 429);
  assert.equal((await s.call(login, { email: "owner@example.com", password: OWNER_PW }, "7.7.7.7")).status, 200);
});

test("вход: перебор с многих адресов упирается в общий потолок по почте", async (t) => {
  const s = setup(t);
  let passed = 0;
  for (let i = 0; i < 150; i++) {
    const r = await s.call(login, { email: "owner@example.com", password: "wrong" }, `6.6.${Math.floor(i / 10)}.1`);
    if (r.status === 401) passed++;
  }
  assert.equal(passed, 100);
});

for (const [name, handler, body] of [
  ["сброс пароля", forgot, () => ({ email: "owner@example.com" })],
  ["повторное письмо", resend, () => ({ email: "owner@example.com" })],
  ["регистрация", signup, () => form("owner@example.com", OTHER_PW, "somebody")],
]) {
  test(`${name}: чужой адрес не расходует лимит владельца почты`, async (t) => {
    const s = setup(t);
    for (let i = 0; i < 30; i++) await s.call(handler, body(), "6.6.6.6");
    assert.equal((await s.call(handler, body(), "7.7.7.7")).status, 202);
  });
}

// ---------- 2. чужой пароль на чужой почте ----------
test("подтверждение почты требует пароль, заданный при регистрации", async (t) => {
  const s = setup(t);
  const email = "victim@example.com";
  await s.call(signup, form(email, OTHER_PW, "stranger"), "6.6.6.6");
  await s.call(signup, form(email, OWNER_PW, "victim"), "7.7.7.7"); // владелец получает новую ссылку
  const token = s.lastToken(email);
  assert.equal((await s.call(verify, { token })).status, 403, "одной ссылки мало");
  assert.equal((await s.call(verify, { token, password: OWNER_PW })).status, 403);
  assert.equal(verified(s.env, email), 0);
  assert.equal((await s.call(login, { email, password: OTHER_PW }, "6.6.6.6")).status, 403, "чужой так и не вошёл");
});

test("владелец почты забирает неподтверждённый аккаунт через сброс пароля", async (t) => {
  const s = setup(t);
  const email = "victim@example.com";
  await s.call(signup, form(email, OTHER_PW, "stranger"), "6.6.6.6");
  const oldVerify = s.lastToken(email);
  assert.equal((await s.call(forgot, { email }, "7.7.7.7")).status, 202);
  const token = s.lastToken(email);
  assert.notEqual(token, oldVerify, "пришла ссылка сброса");
  assert.equal((await s.call(reset, { token, password: OWNER_PW }, "7.7.7.7")).status, 200);
  assert.equal(verified(s.env, email), 1);
  assert.equal((await s.call(login, { email, password: OWNER_PW }, "7.7.7.7")).status, 200);
  assert.equal((await s.call(login, { email, password: OTHER_PW }, "6.6.6.6")).status, 401);
  assert.equal((await s.call(verify, { token: oldVerify, password: OTHER_PW }, "6.6.6.6")).status, 400, "старая ссылка сгорела");
});

test("обычная регистрация: ссылка и свой пароль подтверждают почту один раз", async (t) => {
  const s = setup(t);
  const email = "owner@example.com";
  await s.call(signup, form(email, OWNER_PW, "owner_nick"));
  const token = s.lastToken(email);
  assert.equal((await s.call(verify, { token, password: "typo typo typo" })).status, 403);
  assert.equal((await s.call(verify, { token, password: OWNER_PW })).status, 200, "после опечатки ссылка жива");
  assert.equal(verified(s.env, email), 1);
  assert.equal((await s.call(verify, { token, password: OWNER_PW })).status, 400);
});

// ---------- 3. форма связи ----------
test("форма связи: один адрес не выключает её всем", async (t) => {
  const s = setup(t);
  const msg = { name: "Имя", email: "a@example.com", message: "достаточно длинное сообщение" };
  for (let i = 0; i < 400; i++) await s.call(contact, msg, "6.6.6.6");
  assert.equal((await s.call(contact, msg, "7.7.7.7")).status, 202);
  assert.equal(s.env.DB.one("SELECT count(*) AS n FROM messages").n, 6);
});

// ---------- админ: второй шаг для чтения данных и короткая сессия ----------
const DAY = 86400;
const ADMIN = "boss@example.com";

async function signIn(s, email) {
  await makeUser(s, email);
  const r = await s.call(login, { email, password: OWNER_PW });
  assert.equal(r.status, 200);
  const cookie = r.cookie.split(";")[0];
  const get = async (handler) => {
    const res = await handler({ request: new Request(`${ORIGIN}/api/x`, { headers: { Cookie: cookie } }), env: s.env });
    return { status: res.status, body: await res.json() };
  };
  return { setCookie: r.cookie, get };
}
const sql = (s, q) => s.env.DB.prepare(q).run();
const lifetime = (s) => s.env.DB.one("SELECT expires_at - created_at AS n FROM sessions").n;

test("админ без второго шага не читает анкету и список входов", async (t) => {
  const s = setup(t);
  s.env.ADMIN_EMAIL = ADMIN;
  const { get } = await signIn(s, ADMIN);
  for (const state of ["enroll", "required"]) {
    if (state === "required") await sql(s, "UPDATE users SET totp_enabled = 1");
    assert.equal((await get(me)).body.user.mfa, state);
    for (const handler of [account, profile]) {
      const r = await get(handler);
      assert.equal(r.status, 403, state);
      assert.equal(r.body.error, "mfa");
    }
  }
  await sql(s, "UPDATE sessions SET mfa_ok = 1");
  assert.equal((await get(account)).status, 200);
  assert.equal((await get(profile)).status, 200);
});

test("обычный пользователь читает свои данные как раньше, сессия 14 дней", async (t) => {
  const s = setup(t);
  s.env.ADMIN_EMAIL = ADMIN;
  const { get, setCookie } = await signIn(s, "user@example.com");
  assert.equal((await get(account)).status, 200);
  assert.equal((await get(profile)).status, 200);
  assert.equal(lifetime(s), 14 * DAY);
  assert.match(setCookie, new RegExp(`Max-Age=${14 * DAY}(;|$)`));
  await sql(s, `UPDATE sessions SET created_at = created_at - ${2 * DAY}`);
  assert.equal((await get(account)).status, 200);
});

test("сессия админа живёт сутки, в том числе выданная раньше на 14 дней", async (t) => {
  const s = setup(t);
  s.env.ADMIN_EMAIL = ADMIN;
  const { get, setCookie } = await signIn(s, ADMIN);
  assert.equal(lifetime(s), DAY);
  assert.match(setCookie, new RegExp(`Max-Age=${DAY}(;|$)`));
  await sql(s, `UPDATE sessions SET created_at = created_at - ${DAY + 60}, expires_at = expires_at + ${13 * DAY}`);
  assert.equal((await get(me)).body.user, null);
});

// ---------- переводы контента ----------
test("переводы: админ сохраняет, посетитель видит свой язык, без перевода — русский", async (t) => {
  const s = setup(t);
  s.env.ADMIN_EMAIL = ADMIN;
  const { setCookie, get } = await signIn(s, ADMIN);
  await sql(s, "UPDATE users SET totp_enabled = 1");
  await sql(s, "UPDATE sessions SET mfa_ok = 1");
  const csrf = (await get(me)).body.csrf ?? s.env.DB.one("SELECT csrf FROM sessions").csrf;
  const api = async (method, path, body) => {
    const request = new Request(`${ORIGIN}/api/admin/${path}`, {
      method, headers: { Cookie: setCookie.split(";")[0], Origin: ORIGIN, "Content-Type": "application/json", "X-CSRF": csrf },
      body: body && JSON.stringify(body),
    });
    const res = await admin({ request, env: s.env, params: { path: path.split("/") } });
    return { status: res.status, body: await res.json() };
  };
  const see = async (handler, lang, slug) => (await handler({
    request: new Request(`${ORIGIN}/x`, { headers: lang ? { Cookie: `cz_lang=${lang}` } : {} }), env: s.env, params: { slug },
  })).text();

  const post = { slug: "t1", title: "Заголовок", tag: "article", summary: "Кратко", body: "<p>Текст</p>", post_date: "2026-01-01", published: 1 };
  const made = await api("POST", "posts", { ...post, title_en: "Heading", summary_en: "Short", body_en: "<p>Words</p>", title_uz: "" });
  assert.equal(made.status, 201);
  assert.match(await see(postPage, null, "t1"), /<h1>Heading<\/h1>[\s\S]*<p>Words<\/p>/, "по умолчанию английский");
  assert.match(await see(postPage, "ru", "t1"), /<h1>Заголовок<\/h1>[\s\S]*<p>Текст<\/p>/);
  assert.match(await see(postPage, "uz", "t1"), /<h1>Заголовок<\/h1>/, "нет перевода — русский");

  // сохранение без полей перевода их не стирает, пустое поле — стирает
  assert.equal((await api("PUT", `posts/${made.body.id}`, post)).status, 200);
  assert.match(await see(postPage, "en", "t1"), /<h1>Heading<\/h1>/);
  assert.equal((await api("PUT", `posts/${made.body.id}`, { ...post, title_en: "" })).status, 200);
  assert.match(await see(postPage, "en", "t1"), /<h1>Заголовок<\/h1>/);
  assert.equal((await api("PUT", `posts/${made.body.id}`, { ...post, title_en: 5 })).status, 400);

  assert.equal((await api("PUT", "portfolio_uz", { about: "Men haqimda matn", skills: [], projects: [] })).status, 200);
  assert.match(await see(portfolioPage, "uz"), /Men haqimda matn/);
  assert.doesNotMatch(await see(portfolioPage, "ru"), /Men haqimda matn/);
  assert.equal((await api("PUT", "portfolio_de", { about: "", skills: [], projects: [] })).status, 404);
});

// ---------- пароль админа меняется только со свежим кодом 2FA ----------
test("админ: ни открытой сессии, ни ссылки из письма мало без кода 2FA", async (t) => {
  const s = setup(t);
  const email = "owner@example.com";
  await makeUser(s, email);
  Object.assign(s.env, { ADMIN_EMAIL: email, TOTP_KEY: Buffer.alloc(32, 7).toString("base64") });
  const secret = new Uint8Array(20).fill(3);
  await s.env.DB.prepare("UPDATE users SET totp_enabled = 1, totp_secret = ?1").bind(await sealSecret(s.env, secret)).run();
  for (const c of ["aaaaa-bbbbb", "ccccc-ddddd"]) {
    await s.env.DB.prepare("INSERT INTO recovery_codes (code_hash, user_id) SELECT ?1, id FROM users").bind(await recoveryHash(s.env, c)).run();
  }
  const hashNow = () => s.env.DB.one("SELECT pw_hash AS h FROM users").h;
  const before = hashNow();

  // смена из открытой админской сессии
  const signIn = await s.call(login, { email, password: OWNER_PW });
  await s.env.DB.prepare("UPDATE sessions SET mfa_ok = 1").run();
  const change = async (code) => {
    const request = new Request(`${ORIGIN}/api/password`, {
      method: "POST",
      headers: { Origin: ORIGIN, "Content-Type": "application/json", Cookie: signIn.cookie.split(";")[0], "X-CSRF": signIn.body.csrf },
      body: JSON.stringify({ current: OWNER_PW, password: OTHER_PW, code }),
    });
    const res = await changePassword({ request, env: s.env, waitUntil: () => {} });
    return { status: res.status, error: (await res.json()).error };
  };
  assert.deepEqual(await change(undefined), { status: 403, error: "code_required" });
  assert.deepEqual(await change("zzzzz-zzzzz"), { status: 403, error: "code_invalid" });
  assert.equal(hashNow(), before);
  assert.equal((await change("aaaaa-bbbbb")).status, 200);
  assert.notEqual(hashNow(), before);

  // сброс по ссылке из письма
  await s.call(forgot, { email });
  const token = s.lastToken(email);
  const after = hashNow();
  const noCode = await s.call(reset, { token, password: OWNER_PW });
  assert.equal(noCode.body.error, "code_required");
  assert.equal(hashNow(), after);
  assert.equal((await s.call(reset, { token, password: OWNER_PW, code: "aaaaa-bbbbb" })).body.error, "code_invalid", "код одноразовый");
  assert.equal((await s.call(reset, { token, password: OWNER_PW, code: "ccccc-ddddd" })).status, 200, "ссылка не сгорела");
});

test("админ: новые резервные коды не выпускаются по одному паролю", async (t) => {
  const s = setup(t);
  const email = "owner@example.com";
  await makeUser(s, email);
  Object.assign(s.env, { ADMIN_EMAIL: email, TOTP_KEY: Buffer.alloc(32, 7).toString("base64") });
  await s.env.DB.prepare("UPDATE users SET totp_enabled = 1, totp_secret = ?1").bind(await sealSecret(s.env, new Uint8Array(20).fill(3))).run();
  await s.env.DB.prepare("INSERT INTO recovery_codes (code_hash, user_id) SELECT ?1, id FROM users").bind(await recoveryHash(s.env, "aaaaa-bbbbb")).run();
  const signIn = await s.call(login, { email, password: OWNER_PW });
  await s.env.DB.prepare("UPDATE sessions SET mfa_ok = 1").run();
  const issue = async (code) => {
    const request = new Request(`${ORIGIN}/api/mfa/recovery/new`, {
      method: "POST",
      headers: { Origin: ORIGIN, "Content-Type": "application/json", Cookie: signIn.cookie.split(";")[0], "X-CSRF": signIn.body.csrf },
      body: JSON.stringify({ password: OWNER_PW, code }),
    });
    const res = await newCodes({ request, env: s.env });
    return { status: res.status, body: await res.json() };
  };
  assert.equal((await issue(undefined)).body.error, "code_required");
  assert.equal((await issue("zzzzz-zzzzz")).body.error, "code_invalid");
  assert.equal(s.env.DB.one("SELECT count(*) AS n FROM recovery_codes").n, 1);
  assert.equal((await issue("aaaaa-bbbbb")).body.recovery.length, 8);
});
