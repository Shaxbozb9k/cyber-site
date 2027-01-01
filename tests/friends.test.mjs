// Друзья и вызовы. Настоящие обработчики и миграции, база: SQLite в памяти.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createSession, now } from "../functions/_lib/core.js";
import { onRequestGet, onRequestPost } from "../functions/api/app/friends.js";

const DIR = new URL("../migrations/", import.meta.url);
const URL_ = "https://cyberzen.uz/api/app/friends";
const DAY = 86400;

function base(people) {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON");
  for (const f of readdirSync(DIR).filter((n) => n.endsWith(".sql")).sort()) raw.exec(readFileSync(new URL(f, DIR), "utf8"));
  const add = raw.prepare("INSERT INTO users (id, email, pw_hash, pw_salt, pw_iter, email_verified, created_at, username, first_name, city) VALUES (?, ?, 'x', 'x', 1, 1, 1, ?, 'Tayna', 'Shahar')");
  people.forEach((name, i) => add.run(i + 1, `u${i + 1}@mail.uz`, name));
  const prepare = (sql, args = []) => {
    const used = [...new Set([...sql.matchAll(/\?(\d+)/g)].map((m) => Number(m[1])))];
    const params = () => {
      assert.equal(args.length, Math.max(0, ...used), "D1 требует ровно столько значений, сколько номеров в запросе");
      return used.length ? [Object.fromEntries(used.map((n) => [`$p${n}`, args[n - 1]]))] : [];
    };
    const stmt = () => raw.prepare(sql.replace(/\?(\d+)/g, "$$p$1"));
    return { bind: (...a) => prepare(sql, a), first: async () => stmt().get(...params()) ?? null, all: async () => ({ results: stmt().all(...params()) }), run: async () => ({ meta: { changes: Number(stmt().run(...params()).changes) } }) };
  };
  return { env: { DB: { prepare }, ACADEMY_OPEN: "1", ADMIN_EMAIL: "boss@mail.uz" }, raw };
}
const enter = async (env, id, admin = false) => {
  const s = await createSession(env, new Request(URL_), id, admin);
  return { Cookie: s.cookie.split(";")[0], "X-CSRF": s.csrf };
};
const answer = async (r) => ({ status: r.status, ...(await r.json()) });
const get = async (env, who) => answer(await onRequestGet({ env, request: new Request(URL_, { headers: who }) }));
const post = async (env, who, body, headers = {}) => answer(await onRequestPost({ env, request: new Request(URL_, { method: "POST", body: JSON.stringify(body), headers: { Origin: "https://cyberzen.uz", "Content-Type": "application/json", ...who, ...headers } }) }));
// ali, vali и другие: do_.ali("ask", { name: "vali" })
async function town(...names) {
  const { env, raw } = base(names);
  const who = {}, act = {};
  for (const [i, n] of names.entries()) if (n) { who[n] = await enter(env, i + 1); act[n] = (action, more = {}) => post(env, who[n], { action, ...more }); }
  const see = (n) => get(env, who[n]);
  const befriend = async (x, y) => { await act[x]("ask", { name: y }); assert.equal((await act[y]("accept", { name: x })).status, 200); };
  return { env, raw, who, act, see, befriend };
}
const solve = (raw, id, count, at, tag = "t") => { for (let n = 0; n < count; n++) raw.prepare("INSERT INTO academy_solved VALUES (?, ?, ?, 'x', ?)").run(id, `${tag}${at}`, n, at); };
const names = (list) => list.map((x) => x.name);

test("друзья: заявка, согласие, удаление", async () => {
  const { act, see } = await town("ali", "vali");
  assert.deepEqual((await act.ali("ask", { name: " VALI " })).outgoing, ["vali"]);
  const v = await see("vali");
  assert.deepEqual([v.incoming, v.friends, v.open], [["ali"], [], true]);
  assert.deepEqual(names((await act.vali("accept", { name: "ali" })).friends), ["ali"]);
  assert.deepEqual([names((await see("ali")).friends), (await see("ali")).outgoing], [["vali"], []]);
  await act.ali("remove", { name: "vali" });
  assert.deepEqual([(await see("ali")).friends, (await see("vali")).friends], [[], []]);
});

test("друзья: встречная заявка сразу делает друзьями", async () => {
  const { act, see } = await town("ali", "vali");
  await act.ali("ask", { name: "vali" });
  assert.deepEqual(names((await act.vali("ask", { name: "ali" })).friends), ["ali"]);
  assert.deepEqual(names((await see("ali")).friends), ["vali"]);
});

test("друзья: чужую заявку и свою собственную принять нельзя", async () => {
  const { act, see } = await town("ali", "vali", "gani");
  await act.ali("ask", { name: "vali" });
  assert.equal((await act.gani("accept", { name: "ali" })).error, "not_found");
  assert.equal((await act.ali("accept", { name: "vali" })).error, "not_found");
  assert.deepEqual([(await see("ali")).friends, (await see("gani")).friends], [[], []]);
});

test("друзья: отказ, закрытый приём и блокировка для отправителя неотличимы", async () => {
  const { act, see } = await town("ali", "plain", "closed", "blocker", "refuser");
  await act.closed("open", { on: false });
  await act.blocker("block", { name: "ali" });
  const answers = [];
  for (const n of ["plain", "closed", "blocker", "refuser"]) answers.push((await act.ali("ask", { name: n })).status);
  await act.refuser("decline", { name: "ali" });
  assert.deepEqual(answers, [200, 200, 200, 200]);
  assert.deepEqual((await see("ali")).outgoing, ["blocker", "closed", "plain", "refuser"]);
  for (const [n, want] of [["plain", ["ali"]], ["closed", []], ["blocker", []], ["refuser", []]]) assert.deepEqual((await see(n)).incoming, want, n);
  // отказ нельзя обойти, отозвав заявку и отправив её заново
  await act.ali("remove", { name: "refuser" });
  assert.ok(!(await see("ali")).outgoing.includes("refuser"));
  await act.ali("ask", { name: "refuser" });
  assert.ok((await see("ali")).outgoing.includes("refuser"));
  assert.deepEqual((await see("refuser")).incoming, []);
  // а закрытый приём обходить не надо: открыли, и новая заявка дошла
  await act.closed("open", { on: true });
  await act.ali("remove", { name: "closed" }); await act.ali("ask", { name: "closed" });
  assert.deepEqual((await see("closed")).incoming, ["ali"]);
  // отказавший может позвать сам
  assert.deepEqual(names((await act.refuser("ask", { name: "ali" })).friends), ["ali"]);
});

test("друзья: блокировка рвёт дружбу и вызов, снимает её только сам человек", async () => {
  const { act, see, befriend, raw } = await town("ali", "vali");
  await befriend("ali", "vali");
  await act.ali("call", { name: "vali", days: 3 });
  assert.deepEqual((await act.vali("block", { name: "ali" })).blocked, ["ali"]);
  const a = await see("ali");
  assert.deepEqual([a.friends, a.duels, a.blocked], [[], [], []]);
  assert.equal(raw.prepare("SELECT count(*) AS c FROM duels").get().c, 0);
  assert.equal((await act.vali("ask", { name: "ali" })).error, "you_blocked");
  await act.vali("unblock", { name: "ali" });
  assert.equal((await act.vali("ask", { name: "ali" })).status, 200);
  assert.deepEqual((await see("ali")).incoming, ["vali"]);
});

test("друзья: очки видны, только пока человек сам в рейтинге; личного нет нигде", async () => {
  const { act, see, befriend, raw } = await town("ali", "vali", "gani");
  solve(raw, 2, 3, now() - 10); solve(raw, 2, 4, now() - 8 * DAY);
  await befriend("ali", "vali");
  await act.gani("ask", { name: "ali" });
  assert.deepEqual((await see("ali")).friends, [{ name: "vali", points: null, week: null }]);
  raw.exec("UPDATE users SET rating = 1 WHERE id = 2");
  assert.deepEqual((await see("ali")).friends, [{ name: "vali", points: 70, week: 30 }]);
  raw.exec("UPDATE users SET rating = 0 WHERE id = 2");
  const last = await see("ali");
  assert.equal(last.friends[0].points, null);
  assert.deepEqual(last.incoming, ["gani"]); // в заявке только ник
  assert.doesNotMatch(JSON.stringify(last), /mail\.uz|Tayna|Shahar/);
});

test("друзья: себя, несуществующего, админа, заблокированного и неподтверждённого не найти", async () => {
  const { act, raw, env } = await town("ali", "boss1", "bad", "raw1", "vali");
  raw.exec("UPDATE users SET email = 'boss@mail.uz' WHERE id = 2; UPDATE users SET blocked_at = 5 WHERE id = 3; UPDATE users SET email_verified = 0 WHERE id = 4");
  assert.equal((await act.ali("ask", { name: "ali" })).error, "self");
  for (const n of ["nobody", "boss1", "bad", "raw1"]) assert.equal((await act.ali("ask", { name: n })).error, "not_found", n);
  for (const n of ["va", "%", "vali%", 5, null, undefined, "v'--"]) assert.equal((await act.ali("ask", { name: n })).error, "bad_request", String(n));
  // заблокированный владельцем друг исчезает из списка
  await act.ali("ask", { name: "vali" }); await act.vali("accept", { name: "ali" });
  raw.exec("UPDATE users SET blocked_at = 5 WHERE id = 5");
  assert.deepEqual((await get(env, await enter(env, 1))).friends, []);
});

test("друзья: пределы на поиск, заявки и число друзей", async () => {
  const crowd = Array.from({ length: 130 }, (_, i) => `p${i}x`);
  const { act, raw, see } = await town("ali", "vali", ...crowd);
  let last;
  for (let i = 0; i < 30; i++) last = await act.ali("ask", { name: `none${i}` });
  assert.equal(last.error, "not_found");
  assert.equal((await act.ali("ask", { name: "vali" })).status, 429); // перебор ников упёрся в предел
  for (let i = 0; i < 20; i++) assert.equal((await act.vali("ask", { name: `p${i}x` })).status, 200);
  assert.equal((await act.vali("ask", { name: "p21x" })).status, 429);
  raw.exec("DELETE FROM rate_limits; DELETE FROM friends");
  for (let i = 0; i < 99; i++) raw.prepare("INSERT INTO friends VALUES (1, ?, 1, 0, 1, 1)").run(i + 3);
  await act.p100x("ask", { name: "ali" }); await act.p101x("ask", { name: "ali" });
  assert.equal((await act.ali("accept", { name: "p100x" })).friends.length, 100);
  assert.equal((await act.ali("accept", { name: "p101x" })).error, "friends_full");
  assert.deepEqual((await see("ali")).incoming, ["p101x"]);
});

test("вызов: считается только решённое между началом и концом", async () => {
  const { act, see, befriend, raw } = await town("ali", "vali");
  await befriend("ali", "vali");
  const called = await act.ali("call", { name: "vali", days: 3 });
  assert.deepEqual([called.duels[0].state, called.duels[0].sent, called.duels[0].me], ["called", true, null]);
  const id = called.duels[0].id;
  assert.equal((await act.ali("take", { id })).error, "not_found"); // принять свой же вызов нельзя
  const taken = await act.vali("take", { id });
  assert.deepEqual([taken.duels[0].state, taken.duels[0].sent, taken.duels[0].until - raw.prepare("SELECT starts_at AS s FROM duels").get().s], ["active", false, 3 * DAY]);
  const t = now();
  raw.prepare("UPDATE duels SET starts_at = ?, ends_at = ?").run(t - 2 * DAY, t + DAY);
  solve(raw, 1, 5, t - 3 * DAY); solve(raw, 1, 2, t - DAY); solve(raw, 2, 3, t - DAY); // первые пять решены до начала
  const live = (await see("ali")).duels[0];
  assert.deepEqual([live.me, live.other, (await see("vali")).duels[0].me], [20, 30, 30]); // счёт виден обоим, хотя рейтинг выключен
  assert.equal((await see("ali")).friends[0].points, null);
  raw.prepare("UPDATE duels SET starts_at = ?, ends_at = ?").run(t - 4 * DAY, t - DAY);
  solve(raw, 1, 9, t - 60, "late"); // решено уже после конца
  const a = await see("ali"), v = await see("vali");
  assert.deepEqual([a.duels[0].state, a.duels[0].me, a.duels[0].other, a.won, a.lost, a.even], ["done", 70, 30, 1, 0, 0]);
  assert.deepEqual([v.won, v.lost], [0, 1]);
});

test("вызов: ничья, и счёт побед остаётся после конца дружбы", async () => {
  const { act, see, befriend, raw } = await town("ali", "vali");
  await befriend("ali", "vali");
  const t = now();
  raw.prepare("INSERT INTO duels (from_id, to_id, days, created_at, starts_at, ends_at) VALUES (1, 2, 3, 1, ?, ?)").run(t - 4 * DAY, t - DAY);
  assert.deepEqual([(await see("ali")).even, (await see("ali")).duels.length], [1, 1]);
  await act.ali("remove", { name: "vali" });
  assert.deepEqual([(await see("ali")).even, (await see("ali")).duels.length], [1, 0]);
});

test("вызов: только другу, один на пару, срок 3 или 7, не больше пяти", async () => {
  const { act, befriend, raw } = await town("ali", "vali", "b1x", "b2x", "b3x", "b4x", "b5x", "gani");
  assert.equal((await act.ali("call", { name: "vali", days: 3 })).error, "not_friends");
  await act.ali("ask", { name: "vali" });
  assert.equal((await act.ali("call", { name: "vali", days: 3 })).error, "not_friends"); // заявки мало
  await act.vali("accept", { name: "ali" });
  for (const days of [0, 1, 4, 30, "3", null]) assert.equal((await act.ali("call", { name: "vali", days })).error, "bad_request");
  assert.equal((await act.ali("call", { name: "vali", days: 7 })).status, 200);
  assert.equal((await act.vali("call", { name: "ali", days: 3 })).error, "duel_exists");
  for (const n of ["b1x", "b2x", "b3x", "b4x", "b5x"]) await befriend("ali", n);
  for (const n of ["b1x", "b2x", "b3x", "b4x"]) assert.equal((await act.ali("call", { name: n, days: 3 })).status, 200);
  assert.equal((await act.ali("call", { name: "b5x", days: 3 })).error, "duels_full");
  const five = (await act.b5x("call", { name: "ali", days: 3 })).duels[0].id; // позвать самого занятого можно
  assert.equal((await act.ali("take", { id: five })).error, "duels_full");
  assert.equal((await act.gani("take", { id: five })).error, "not_found");
  assert.equal((await act.gani("drop", { id: five })).error, "not_found");
  assert.equal((await act.ali("drop", { id: five })).status, 200);
  assert.equal(raw.prepare("SELECT count(*) AS c FROM duels WHERE id = ?").get(five).c, 0);
});

test("вызов: без ответа сгорает через двое суток, начатый не отменить", async () => {
  const { act, see, befriend, raw } = await town("ali", "vali");
  await befriend("ali", "vali");
  const id = (await act.ali("call", { name: "vali", days: 3 })).duels[0].id;
  raw.prepare("UPDATE duels SET created_at = ?").run(now() - 2 * DAY - 1);
  assert.deepEqual((await see("vali")).duels, []);
  assert.equal((await act.vali("take", { id })).error, "not_found");
  const next = (await act.vali("call", { name: "ali", days: 3 })).duels[0].id; // старый не мешает новому
  await act.ali("take", { id: next });
  assert.equal((await act.ali("drop", { id: next })).error, "not_found");
});

test("вызов: предупреждение, что у соперника почти не осталось заданий, без числа", async () => {
  const { act, see, befriend, raw } = await town("ali", "vali");
  await befriend("ali", "vali");
  for (let i = 0; i < 6; i++) raw.prepare("INSERT INTO lessons (slug, lang, title, body, published, created_at, updated_at) VALUES (?, 'uz', 'T', '[tasks]', 1, 1, 1)").run(`q${i}`);
  await act.ali("call", { name: "vali", days: 3 });
  const few = async () => { const d = (await see("ali")).duels[0]; return [d.few_me, d.few_other]; };
  assert.deepEqual(await few(), [false, false]);
  raw.exec("INSERT INTO academy_solved VALUES (2, 'q0', 0, 'x', 1), (2, 'q1', 0, 'x', 1)");
  assert.deepEqual(await few(), [false, true]);
});

test("друзья: чужой сайт, нет токена, гость, админ, без ника, мусор", async () => {
  const { env, raw, who, act } = await town("ali", null, "boss1");
  const ask = { action: "open", on: false };
  assert.equal((await get(env, {})).status, 401);
  assert.equal((await post(env, {}, ask)).status, 401);
  assert.equal((await post(env, who.ali, ask, { Origin: "https://evil.example" })).status, 403);
  assert.equal((await post(env, who.ali, ask, { "X-CSRF": "no" })).status, 403);
  for (const b of [{}, { action: "constructor" }, { action: "toString" }, { action: "open", on: 1 }, { action: "take", id: "1" }, { action: "drop" }]) assert.equal((await post(env, who.ali, b)).error, "bad_request", JSON.stringify(b));
  assert.equal((await get({ ...env, ACADEMY_OPEN: "0" }, who.ali)).error, "closed");
  assert.equal((await post(env, await enter(env, 2), { action: "ask", name: "ali" })).error, "no_username");
  raw.exec("UPDATE users SET email = 'boss@mail.uz', totp_enabled = 1 WHERE id = 3");
  const boss = await enter(env, 3, true);
  raw.exec("UPDATE sessions SET mfa_ok = 1");
  assert.equal((await get(env, boss)).error, "admin");
  assert.equal((await post(env, boss, { action: "ask", name: "ali" })).error, "admin");
  let last;
  for (let i = 0; i < 121; i++) last = await act.ali("open", { on: true });
  assert.equal(last.status, 429);
});

test("друзья: удаление аккаунта убирает все связи", async () => {
  const { act, see, befriend, raw } = await town("ali", "vali", "gani");
  await befriend("ali", "vali");
  await act.ali("call", { name: "vali", days: 3 }); await act.gani("block", { name: "vali" });
  raw.exec("DELETE FROM users WHERE id = 2");
  for (const t of ["friends", "duels", "blocks"]) assert.equal(raw.prepare(`SELECT count(*) AS c FROM ${t}`).get().c, 0, t);
  assert.deepEqual((await see("ali")).friends, []);
});

test("друзья: правила говорят о них на трёх языках", () => {
  for (const [f, text] of [["dist/terms.html", "Счёт вызова видят оба его участника"], ["dist/privacy.html", "Счёт вызова видят оба его участника"], ["dist/terms.html", "Личных сообщений между пользователями нет"], ["dist/assets/js/i18n-dict.js", "Both participants see the score of a duel"], ["dist/assets/js/i18n-dict.js", "Bellaşuv hisobini ikkala iştirokçi"]]) assert.equal(readFileSync(f, "utf8").split(text).length, 2, `${f}: ${text}`);
});
