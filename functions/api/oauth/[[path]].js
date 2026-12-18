// Вход и регистрация через Google и GitHub.
//   GET  /api/oauth/providers          какие кнопки показывать (настроены ли ключи)
//   GET  /api/oauth/<кто>              уход на сайт Google или GitHub
//   GET  /api/oauth/<кто>/callback     возврат оттуда: вход или переход к выбору никнейма
//   GET  /api/oauth/pending            что подставить в форму завершения
//   POST /api/oauth/finish             { username, first_name, last_name, terms } — создать аккаунт
// Ключи задаются секретами GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET и GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET.
// Админский аккаунт этим способом не открывается: у него только пароль и второй шаг.
import {
  allow, audit, b64, checkPost, cleanEmail, clientIp, createSession, fail, json, now, passwordRecord,
  randomToken, readJson, safeEqual, unb64, withBlockedColumn,
} from "../../_lib/core.js";
import { NAME_RE, readUsername, tidy } from "../../_lib/profile.js";

const PENDING_TTL = 15 * 60;
const enc = new TextEncoder();

const PROVIDERS = {
  google: {
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    scope: "openid email profile",
    keys: (env) => [env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET],
    async person(access) {
      const u = await getJson("https://openidconnect.googleapis.com/v1/userinfo", access);
      return { email: u.email_verified === true ? u.email : null, first: u.given_name, last: u.family_name };
    },
  },
  github: {
    authorize: "https://github.com/login/oauth/authorize",
    token: "https://github.com/login/oauth/access_token",
    scope: "read:user user:email",
    keys: (env) => [env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET],
    async person(access) {
      const emails = await getJson("https://api.github.com/user/emails", access);
      const main = Array.isArray(emails) ? emails.find((e) => e.primary && e.verified) : null;
      const u = await getJson("https://api.github.com/user", access);
      const [first, ...rest] = tidy(u.name).split(" ");
      return { email: main ? main.email : null, first, last: rest.join(" ") };
    },
  },
};

async function getJson(url, access) {
  const r = await fetch(url, {
    headers: { Authorization: `Bearer ${access}`, Accept: "application/json", "User-Agent": "oauth-login" },
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

const configured = (env, p) => p.keys(env).every(Boolean);
// Возврат идёт на тот же домен, с которого начали: cookie со state другой домен не увидит.
// Чужой адрес подставить нельзя: Google и GitHub принимают только адреса, записанные в их настройках.
const redirectUri = (request, name) => `${new URL(request.url).origin}/api/oauth/${name}/callback`;

// Cookie Lax, а не Strict: возврат с Google или GitHub — переход с чужого сайта.
function cookie(request, name, value, maxAge) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${name}=${value}; Path=/api/oauth; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}
const readCookie = (request, name) =>
  (request.headers.get("Cookie") || "").split(";").map((c) => c.trim()).find((c) => c.startsWith(name + "="))?.slice(name.length + 1) || "";

// Данные между возвратом и выбором никнейма лежат в cookie с подписью: подделать почту в ней нельзя.
const hmacKey = (secret) => crypto.subtle.importKey("raw", enc.encode("pending:" + secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
const sign = async (secret, text) => b64(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(text)));
async function seal(env, data) {
  const body = b64(enc.encode(JSON.stringify(data)));
  return `${body}.${await sign(PROVIDERS[data.p].keys(env)[1], body)}`;
}
async function unseal(env, request) {
  const [body, mac] = readCookie(request, "oauth_new").split(".");
  if (!body || !mac) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(unb64(body)));
    const p = PROVIDERS[data.p];
    if (!p || !configured(env, p) || data.exp <= now()) return null;
    return safeEqual(enc.encode(await sign(p.keys(env)[1], body)), enc.encode(mac)) ? data : null;
  } catch {
    return null;
  }
}

// Не 302: после перехода с чужого сайта браузер не отправил бы Strict-cookie сессии.
// Страница сама открывает адрес на нашем сайте, и этот переход уже свой.
function goto(path, cookies = []) {
  const headers = new Headers({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(`<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${path}"><title>…</title><a href="${path}">→</a>`, { headers });
}

const isAdminEmail = (env, email) => !!env.ADMIN_EMAIL && env.ADMIN_EMAIL.trim().toLowerCase() === email;
const findUser = (env, email) => withBlockedColumn((has) => env.DB.prepare(
  `SELECT id, email_verified${has ? ", blocked_at" : ""} FROM users WHERE email = ?1`
).bind(email).first());

async function callback(env, request, name, provider) {
  const url = new URL(request.url);
  const clear = cookie(request, "oauth_state", "", 0);
  const back = (code) => goto(`/login?oauth=${code}`, [clear]);
  const state = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  const expected = readCookie(request, "oauth_state");
  if (!code || !state || !expected || !safeEqual(enc.encode(`${name}.${state}`), enc.encode(expected))) return back("failed");
  if (!(await allow(env, `oauth:ip:${clientIp(request)}`, 30, 900))) return back("rate");

  let person;
  try {
    const [id, secret] = provider.keys(env);
    const r = await fetch(provider.token, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "oauth-login" },
      body: new URLSearchParams({ client_id: id, client_secret: secret, code, redirect_uri: redirectUri(request, name), grant_type: "authorization_code" }),
      signal: AbortSignal.timeout(10000),
    });
    const token = await r.json();
    if (!token.access_token) throw new Error("no token");
    person = await provider.person(token.access_token);
  } catch {
    return back("failed");
  }
  const email = cleanEmail(person.email);
  if (!email) return back("noemail"); // сервис не подтвердил почту: по ней нельзя ни входить, ни регистрировать
  if (isAdminEmail(env, email)) {
    await audit(env, request, "oauth.admin_refused", email, name);
    return back("admin");
  }

  const user = await findUser(env, email);
  if (!user) {
    const data = { p: name, email, first: tidy(person.first).slice(0, 50), last: tidy(person.last).slice(0, 50), exp: now() + PENDING_TTL };
    return goto("/welcome", [clear, cookie(request, "oauth_new", await seal(env, data), PENDING_TTL)]);
  }
  if (user.blocked_at) {
    await audit(env, request, "login.blocked_user", email);
    return back("blocked");
  }
  if (user.email_verified !== 1) {
    // Аккаунт завели, но почту не подтвердили: пароль мог задать посторонний. Владелец почты получает аккаунт,
    // а прежний пароль, ссылки из писем и сессии перестают действовать.
    const rec = await passwordRecord(randomToken(32));
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET email_verified = 1, pw_hash = ?2, pw_salt = ?3, pw_iter = ?4 WHERE id = ?1").bind(user.id, rec.hash, rec.salt, rec.iter),
      env.DB.prepare("DELETE FROM email_tokens WHERE user_id = ?1").bind(user.id),
      env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1").bind(user.id),
    ]);
  }
  const s = await createSession(env, request, user.id, false);
  await audit(env, request, "login.ok", email, name);
  return goto("/account", [clear, s.cookie]);
}

async function finish(env, request) {
  const bad = checkPost(request);
  if (bad) return bad;
  const data = await unseal(env, request);
  if (!data) return fail("oauth_expired", 401);
  if (!(await allow(env, `oauth-finish:ip:${clientIp(request)}`, 20, 3600))) return fail("rate", 429, { "Retry-After": "3600" });
  const body = await readJson(request);
  if (!body) return fail("bad_json");
  const first = tidy(body.first_name), last = tidy(body.last_name);
  if (!NAME_RE.test(first)) return fail("bad_first");
  if (!NAME_RE.test(last)) return fail("bad_last");
  const username = readUsername(body.username);
  if (!username) return fail("bad_username");
  if (body.terms !== true) return fail("no_terms");
  if (isAdminEmail(env, data.email) || (await findUser(env, data.email))) return fail("oauth_expired", 401);

  // Пароля у такого аккаунта нет: хеш берётся от случайной строки. Задать свой можно через «Забыли пароль?».
  const rec = await passwordRecord(randomToken(32));
  let userId;
  try {
    const r = await env.DB.prepare(
      "INSERT INTO users (email, pw_hash, pw_salt, pw_iter, email_verified, created_at, first_name, last_name, username, terms_at) " +
      "VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6, ?7, ?8, ?5)"
    ).bind(data.email, rec.hash, rec.salt, rec.iter, now(), first, last, username).run();
    userId = r.meta.last_row_id;
  } catch (e) {
    if (/username/i.test(String(e && e.message))) return fail("username_taken", 409);
    return fail("oauth_expired", 401);
  }
  const s = await createSession(env, request, userId, false);
  await audit(env, request, "signup", data.email, data.p);
  const res = json({ ok: true });
  res.headers.append("Set-Cookie", s.cookie);
  res.headers.append("Set-Cookie", cookie(request, "oauth_new", "", 0));
  return res;
}

export async function onRequest({ request, env }) {
  const [, name = "", step = ""] = /^\/api\/oauth\/([a-z]+)(?:\/([a-z]+))?\/?$/.exec(new URL(request.url).pathname) || [];
  if (name === "finish" && !step) return request.method === "POST" ? finish(env, request) : fail("method", 405);
  if (request.method !== "GET") return fail("method", 405);
  if (name === "providers" && !step) return json(Object.fromEntries(Object.entries(PROVIDERS).map(([k, p]) => [k, configured(env, p)])));
  if (name === "pending" && !step) {
    const data = await unseal(env, request);
    return data ? json({ email: data.email, first_name: data.first, last_name: data.last }) : fail("oauth_expired", 401);
  }
  const provider = Object.hasOwn(PROVIDERS, name) ? PROVIDERS[name] : null;
  if (!provider || !configured(env, provider)) return fail("not_found", 404);
  if (step === "callback") return callback(env, request, name, provider);
  if (step) return fail("not_found", 404);

  // У GitHub OAuth App только один адрес возврата, поэтому со второго домена вход продолжается на основном (SITE_ORIGIN).
  const main = (env.SITE_ORIGIN || "").replace(/\/$/, "");
  if (name === "github" && main && new URL(request.url).origin !== main) {
    return new Response(null, { status: 302, headers: { Location: `${main}/api/oauth/github`, "Cache-Control": "no-store" } });
  }
  const state = randomToken(24);
  const to = new URL(provider.authorize);
  to.search = new URLSearchParams({
    client_id: provider.keys(env)[0], redirect_uri: redirectUri(request, name), response_type: "code", scope: provider.scope, state,
  }).toString();
  return new Response(null, { status: 302, headers: { Location: to.href, "Cache-Control": "no-store", "Set-Cookie": cookie(request, "oauth_state", `${name}.${state}`, 600) } });
}
