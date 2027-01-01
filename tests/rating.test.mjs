// Рейтинг Академии. Настоящие обработчики и миграции, база: SQLite в памяти.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createSession, now } from "../functions/_lib/core.js";
import { onRequestGet, onRequestPost } from "../functions/api/app/rating.js";
import { onRequestPost as solve } from "../functions/api/academy.js";
import { onRequestPost as saveProfile } from "../functions/api/profile.js";

const DIR = new URL("../migrations/", import.meta.url);
const URL_ = "https://cyberzen.uz/api/app/rating";
const DAY = 86400;

function base(people) {
  const raw = new DatabaseSync(":memory:");
  for (const f of readdirSync(DIR).filter((n) => n.endsWith(".sql")).sort()) raw.exec(readFileSync(new URL(f, DIR), "utf8"));
  const add = raw.prepare("INSERT INTO users (id, email, pw_hash, pw_salt, pw_iter, email_verified, created_at, username, first_name, city) VALUES (?, ?, 'x', 'x', 1, 1, 1, ?, 'Tayna', 'Shahar')");
  people.forEach((name, i) => add.run(i + 1, `u${i + 1}@mail.uz`, name));
  const prepare = (sql, args = []) => {
    const params = () => { const used = [...new Set([...sql.matchAll(/\?(\d+)/g)].map((m) => Number(m[1])))]; return used.length ? [Object.fromEntries(used.map((n) => [`$p${n}`, args[n - 1]]))] : []; };
    const stmt = () => raw.prepare(sql.replace(/\?(\d+)/g, "$$p$1"));
    return { bind: (...a) => prepare(sql, a), first: async () => stmt().get(...params()) ?? null, all: async () => ({ results: stmt().all(...params()) }), run: async () => ({ meta: { changes: Number(stmt().run(...params()).changes) } }) };
  };
  return { env: { DB: { prepare }, ACADEMY_OPEN: "1", ADMIN_EMAIL: "u9@mail.uz" }, raw };
}
const solved = (raw, id, count, ago = 0) => { for (let n = 0; n < count; n++) raw.prepare("INSERT INTO academy_solved VALUES (?, ?, ?, 'x', ?)").run(id, `l${ago}`, n, now() - ago); };
const enter = async (env, id, admin = false) => {
  const s = await createSession(env, new Request(URL_), id, admin);
  return { Cookie: s.cookie.split(";")[0], "X-CSRF": s.csrf };
};
const get = async (env, who) => { const r = await onRequestGet({ env, request: new Request(URL_, { headers: who }) }); return { status: r.status, body: await r.json() }; };
const post = async (env, who, body, headers = {}) => {
  const r = await onRequestPost({ env, request: new Request(URL_, { method: "POST", body: JSON.stringify(body), headers: { Origin: "https://cyberzen.uz", "Content-Type": "application/json", ...who, ...headers } }) });
  return { status: r.status, body: await r.json() };
};
const short = (rows) => rows.map((r) => `${r.place} ${r.name} ${r.points}${r.me ? " me" : ""}`);

test("рейтинг: по умолчанию выключен, виден только тот, кто включил сам", async () => {
  const { env, raw } = base(["ali", "vali"]);
  solved(raw, 1, 3); solved(raw, 2, 5);
  const ali = await enter(env, 1), vali = await enter(env, 2);
  const before = await get(env, ali);
  assert.deepEqual([before.body.joined, before.body.all, before.body.week, before.body.times.length], [false, [], [], 3]);
  assert.deepEqual(short((await post(env, ali, { on: true })).body.all), ["1 ali 30 me"]);
  assert.deepEqual(short((await get(env, vali)).body.all), ["1 ali 30"]);
  assert.deepEqual(short((await post(env, vali, { on: true })).body.all), ["1 vali 50 me", "2 ali 30"]);
  const off = await post(env, vali, { on: false });
  assert.deepEqual([off.body.joined, short(off.body.all)], [false, ["1 ali 30"]]);
  assert.equal(raw.prepare("SELECT count(*) AS c FROM academy_solved WHERE user_id = 2").get().c, 5); // прогресс при выходе цел
});

test("рейтинг: наружу идут только никнейм и очки", async () => {
  const { env, raw } = base(["ali", "vali"]);
  solved(raw, 2, 1);
  await post(env, await enter(env, 2), { on: true });
  const { body } = await get(env, await enter(env, 1));
  assert.deepEqual(body.all, [{ place: 1, name: "vali", points: 10, me: false }]);
  assert.doesNotMatch(JSON.stringify(body), /mail\.uz|Tayna|Shahar/);
});

test("рейтинг: неделя, равные очки и своё место ниже полусотни", async () => {
  const { env, raw } = base(["me", "old", "first", ...Array.from({ length: 60 }, (_, i) => `p${i}x`)]);
  env.ADMIN_EMAIL = "";
  raw.exec("UPDATE users SET rating = 1");
  solved(raw, 1, 1, 100); solved(raw, 2, 9, 8 * DAY); solved(raw, 3, 2, 300);
  for (let id = 4; id <= 63; id++) solved(raw, id, 2, 200);
  const { body } = await get(env, await enter(env, 1));
  assert.deepEqual(short(body.all.slice(0, 2)), ["1 old 90", "2 first 20"]); // набрал 20 раньше остальных
  assert.equal(body.all.length, 51);
  assert.deepEqual(short(body.all.slice(-1)), ["63 me 10 me"]);
  assert.equal(body.week[0].name, "first");
  assert.ok(!body.week.some((r) => r.name === "old"));
});

test("рейтинг: админ, заблокированный и человек без никнейма в таблицу не попадают", async () => {
  const { env, raw } = base(["ali", "bad", null, "p4x", "p5x", "p6x", "p7x", "p8x", "boss"]);
  for (const id of [1, 2, 3, 9]) solved(raw, id, 2);
  raw.exec("UPDATE users SET rating = 1; UPDATE users SET blocked_at = 5 WHERE id = 2; UPDATE users SET totp_enabled = 1 WHERE id = 9");
  const ali = await enter(env, 1), boss = await enter(env, 9, true);
  assert.deepEqual(short((await get(env, ali)).body.all), ["1 ali 20 me"]);
  assert.equal((await get(env, boss)).status, 401); // без второго шага
  assert.equal((await post(env, boss, { on: true })).status, 403);
  raw.exec("UPDATE sessions SET mfa_ok = 1");
  const seen = await get(env, boss);
  assert.deepEqual([seen.body.admin, seen.body.joined], [true, false]);
  assert.equal((await post(env, boss, { on: true })).body.error, "admin");
  const none = await post(env, await enter(env, 3), { on: true });
  assert.deepEqual([none.status, none.body.error], [409, "no_username"]);
});

test("никнейм админа: задаётся один раз после второго шага и в рейтинг его не пускает", async () => {
  const { env, raw } = base(["ali", null, null, null, null, null, null, null, null]);
  raw.exec("UPDATE users SET totp_enabled = 1 WHERE id = 9");
  const boss = await enter(env, 9, true);
  const save = async (username) => {
    const r = await saveProfile({ env, request: new Request("https://cyberzen.uz/api/profile", { method: "POST", body: JSON.stringify({ username }), headers: { Origin: "https://cyberzen.uz", "Content-Type": "application/json", ...boss } }) });
    return [r.status, (await r.json()).error];
  };
  const nick = () => raw.prepare("SELECT username FROM users WHERE id = 9").get().username;
  assert.deepEqual(await save("boss"), [403, "mfa"]);
  raw.exec("UPDATE sessions SET mfa_ok = 1");
  assert.deepEqual(await save(""), [200, undefined]); // анкету можно сохранить и без никнейма
  assert.deepEqual(await save("admin"), [400, "bad_username"]);
  assert.deepEqual(await save("ali"), [409, "username_taken"]);
  assert.equal(nick(), null);
  assert.deepEqual(await save("Boss"), [200, undefined]);
  assert.equal(nick(), "boss");
  assert.deepEqual(await save("other"), [403, "admin_username"]);
  assert.deepEqual(await save(""), [403, "admin_username"]);
  assert.equal(nick(), "boss");
  assert.equal((await post(env, boss, { on: true })).body.error, "admin");
});

test("рейтинг: чужой сайт, нет токена, гость, мусор и лимит", async () => {
  const { env, raw } = base(["ali"]);
  const ali = await enter(env, 1);
  assert.equal((await get(env, {})).status, 401);
  assert.equal((await post(env, {}, { on: true })).status, 401);
  assert.equal((await post(env, ali, { on: true }, { Origin: "https://evil.example" })).status, 403);
  assert.equal((await post(env, ali, { on: true }, { "X-CSRF": "no" })).status, 403);
  for (const b of [{}, { on: 1 }, { on: "true" }]) assert.equal((await post(env, ali, b)).status, 400);
  assert.equal(raw.prepare("SELECT rating FROM users").get().rating, 0);
  assert.equal((await get({ ...env, ACADEMY_OPEN: "0" }, ali)).body.error, "closed");
  let last;
  for (let i = 0; i < 21; i++) last = await post(env, ali, { on: true });
  assert.equal(last.status, 429);
});

test("рейтинг: очки растут от верного ответа и только один раз", async () => {
  const { env, raw } = base(["ali"]);
  raw.prepare("INSERT INTO lessons (slug, lang, title, body, published, created_at, updated_at) VALUES ('network', 'uz', 'T', ?, 1, 1, 1)").run("<p>x</p>\n[tasks]\n? Port\n= 22\n");
  const ali = await enter(env, 1);
  await post(env, ali, { on: true });
  const answer = (a) => solve({ env, request: new Request("https://cyberzen.uz/api/academy", { method: "POST", body: JSON.stringify({ slug: "network", lang: "uz", n: 0, answer: a }), headers: { Origin: "https://cyberzen.uz", "Content-Type": "application/json", ...ali } }) });
  await answer("23");
  assert.deepEqual((await get(env, ali)).body.all, []);
  await answer("22"); await answer("22");
  assert.deepEqual(short((await get(env, ali)).body.all), ["1 ali 10 me"]);
});

test("рейтинг: правила говорят о нём и больше не обещают, что никнейм вечный", () => {
  const text = "Участие в рейтинге Академии добровольное и по умолчанию выключено.";
  for (const f of ["dist/privacy.html", "dist/terms.html", "assets/js/i18n-dict.js", "dist/assets/js/i18n-dict.js"]) assert.equal(readFileSync(f, "utf8").split(text).length, 2, f);
  assert.doesNotMatch(readFileSync("dist/terms.html", "utf8"), /нельзя менять после регистрации|Почта и никнейм там не меняются/);
  assert.match(readFileSync("dist/terms.html", "utf8"), /не чаще трёх раз в сутки/);
});
