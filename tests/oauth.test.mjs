// Вход через Google и GitHub: настоящий обработчик и миграции, ответы сервисов подменены.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { onRequest as oauth } from "../functions/api/oauth/[[path]].js";
import { onRequestPost as signup } from "../functions/api/signup.js";

const ORIGIN = "http://localhost";
function d1() {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".sql")).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const prepare = (sql, args = []) => {
    const stmt = () => db.prepare(sql.replace(/\?(\d+)/g, "$$p$1"));
    const used = [...new Set([...sql.matchAll(/\?(\d+)/g)].map((m) => Number(m[1])))];
    const params = () => (used.length ? [Object.fromEntries(used.map((n) => [`$p${n}`, args[n - 1]]))] : []);
    return {
      bind: (...a) => prepare(sql, a),
      first: async () => stmt().get(...params()) ?? null,
      all: async () => ({ results: stmt().all(...params()) }),
      run: async () => { const r = stmt().run(...params()); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
    };
  };
  return { prepare, batch: async (l) => { for (const s of l) await s.run(); }, one: (sql, ...a) => db.prepare(sql).get(...a), exec: (sql) => db.exec(sql) };
}
const setup = () => ({ DB: d1(), GOOGLE_CLIENT_ID: "gid", GOOGLE_CLIENT_SECRET: "gsecret", GITHUB_CLIENT_ID: "hid", GITHUB_CLIENT_SECRET: "hsecret", ADMIN_EMAIL: "boss@example.com", DEV_MODE: "1" });
const get = (env, path, cookie = "") => oauth({ request: new Request(ORIGIN + path, { headers: { Cookie: cookie } }), env });
const post = (env, body, cookie) => oauth({ env, request: new Request(`${ORIGIN}/api/oauth/finish`, { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(body) }) });
const cookieOf = (res, name) => res.headers.getSetCookie().find((c) => c.startsWith(name + "="))?.split(";")[0] || "";

// Полный круг: уход на сервис и возврат с кодом. person — что сервис расскажет о человеке.
async function round(env, person, name = "google") {
  const start = await get(env, `/api/oauth/${name}`);
  const state = new URL(start.headers.get("Location")).searchParams.get("state");
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("token")) return Response.json({ access_token: "a" });
    if (u.endsWith("/user/emails")) return Response.json([{ email: person.email, primary: true, verified: person.verified }]);
    return Response.json({ email: person.email, email_verified: person.verified, given_name: "Ali", family_name: "Valiyev", name: "Ali Valiyev" });
  };
  try { return await get(env, `/api/oauth/${name}/callback?code=c&state=${state}`, cookieOf(start, "oauth_state")); }
  finally { globalThis.fetch = real; }
}
const form = { first_name: "Али", last_name: "Валиев", username: "ali_v", terms: true };

test("кнопки видны только при заданных ключах", async () => {
  const env = setup(); delete env.GITHUB_CLIENT_SECRET;
  assert.deepEqual(await (await get(env, "/api/oauth/providers")).json(), { google: true, github: false });
  assert.equal((await get(env, "/api/oauth/github")).status, 404);
});

for (const name of ["google", "github"]) {
  test(`${name}: новый человек выбирает никнейм и получает аккаунт`, async () => {
    const env = setup();
    const back = await round(env, { email: "new@example.com", verified: true }, name);
    assert.match(await back.text(), /url=\/welcome"/);
    const pending = cookieOf(back, "oauth_new");
    assert.equal((await (await get(env, "/api/oauth/pending", pending)).json()).email, "new@example.com");
    const done = await post(env, form, pending);
    assert.equal(done.status, 200);
    assert.match(cookieOf(done, "sid"), /^sid=.{20,}/);
    assert.equal(env.DB.one("SELECT email_verified AS v FROM users WHERE username = 'ali_v'").v, 1);
  });
}

test("подделанная cookie, чужой state и неподтверждённая почта ничего не открывают", async () => {
  const env = setup();
  const back = await round(env, { email: "new@example.com", verified: true });
  const [name, value] = cookieOf(back, "oauth_new").split("=");
  const forged = Buffer.from(JSON.stringify({ p: "google", email: "victim@example.com", exp: 9e9 })).toString("base64");
  assert.equal((await post(env, form, `${name}=${forged}.${value.split(".")[1]}`)).status, 401);
  assert.match(await (await get(env, "/api/oauth/google/callback?code=c&state=x", "oauth_state=google.y")).text(), /oauth=failed/);
  assert.match(await (await round(env, { email: "a@example.com", verified: false })).text(), /oauth=noemail/);
});

test("админский аккаунт через Google не открывается", async () => {
  const env = setup();
  const back = await round(env, { email: "boss@example.com", verified: true });
  assert.match(await back.text(), /oauth=admin/);
  assert.equal(cookieOf(back, "sid"), "");
});

test("чужой пароль на неподтверждённом аккаунте перестаёт действовать", async () => {
  const env = setup();
  const password = "stranger passphrase 456";
  const request = new Request(`${ORIGIN}/api/signup`, { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify({ email: "v@example.com", password, password2: password, first_name: "Ал", last_name: "Ив", username: "stranger", terms: true }) });
  assert.equal((await signup({ request, env })).status, 202);
  const before = env.DB.one("SELECT pw_hash, country, birth_date FROM users WHERE email = 'v@example.com'");
  assert.equal(before.country, null);
  assert.equal(before.birth_date, null);
  const back = await round(env, { email: "v@example.com", verified: true });
  assert.match(await back.text(), /url=\/account"/);
  const after = env.DB.one("SELECT pw_hash, email_verified FROM users WHERE email = 'v@example.com'");
  assert.equal(after.email_verified, 1);
  assert.notEqual(after.pw_hash, before.pw_hash);
});

test("заблокированный не входит", async () => {
  const env = setup();
  await post(env, form, cookieOf(await round(env, { email: "b@example.com", verified: true }), "oauth_new"));
  env.DB.exec("UPDATE users SET blocked_at = 1");
  assert.match(await (await round(env, { email: "b@example.com", verified: true })).text(), /oauth=blocked/);
});

test("два домена: Google возвращает на тот же, GitHub продолжает на основном", async () => {
  const env = { ...setup(), SITE_ORIGIN: "https://main.example" };
  const at = (url) => oauth({ request: new Request(url), env });
  const google = await at("https://second.example/api/oauth/google");
  assert.equal(new URL(google.headers.get("Location")).searchParams.get("redirect_uri"), "https://second.example/api/oauth/google/callback");
  const github = await at("https://second.example/api/oauth/github");
  assert.equal(github.headers.get("Location"), "https://main.example/api/oauth/github");
  assert.match((await at("https://main.example/api/oauth/github")).headers.get("Location"), /^https:\/\/github\.com\//);
});
