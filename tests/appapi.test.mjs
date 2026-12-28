import { test } from "node:test";
import assert from "node:assert/strict";
import { appLessons, appMap } from "../functions/_lib/appapi.js";

const BODY = "<p>Текст</p><script>x()</script>\n[tasks]\n? Порт SSH\n= 22-секретный\n! подсказка\n[quiz]\n? Вопрос\n+ да\n- нет\n= потому что\n[cards]\nSOC :: команда\n";
const ROWS = [
  { slug: "network", lang: "ru", title: "Сеть", body: BODY, updated_at: 5 },
  { slug: "r0-1", lang: "uz", title: "Qonun", body: BODY, updated_at: 7 },
];
const db = (session, count = 1) => ({
  prepare(sql) {
    let args = [];
    const q = {
      bind: (...a) => { args = a; return q; }, run: async () => ({ meta: { changes: 1 } }),
      all: async () => ({ results: sql.includes("academy_solved") ? [{ lesson: "network", n: 0, answer: "22" }]
        : sql.includes("slug IN") ? ROWS.filter((r) => args.includes(r.slug)) : ROWS }),
      first: async () => (sql.includes("rate_limits") ? { count } : sql.includes("sessions") ? session : null),
    };
    return q;
  },
});
const USER = { token_hash: "h", csrf: "c", mfa_ok: 0, created_at: 1, id: 9, email: "a@b.uz", email_verified: 1, totp_enabled: 0, mfa_tg: null };
const req = (path, cookie = "__Secure-sid=abc") => new Request(`https://cyberzen.uz${path}`, { headers: { Cookie: cookie } });
const open = (session, extra = {}) => ({ DB: db(session), ACADEMY_OPEN: "1", ...extra });
const find = (map, id) => map.tracks.flatMap((t) => t.levels.flatMap((l) => l.lessons)).find((x) => x.id === id);

test("приложение: карта открыта гостю, но без чужого прогресса и текстов", async () => {
  const r = await appMap(open(null), req("/api/app/map?lang=uz", ""));
  const text = await r.text(), map = JSON.parse(text);
  assert.equal(map.reader, false);
  assert.deepEqual(map.solved, []);
  assert.equal(find(map, "network").version, "ru-5"); // узбекского нет: запасной русский
  assert.equal(find(map, "logs").version, null);
  assert.equal(map.tracks.length, 8);
  assert.doesNotMatch(text, /Текст|секретный/);
});

test("приложение: вошедший видит свой прогресс, платное помечено", async () => {
  const map = await (await appMap(open(USER, { PAID_ON: "1" }), req("/api/app/map?lang=ru"))).json();
  assert.deepEqual(map.solved, [{ lesson: "network", n: 0, answer: "22" }]);
  assert.equal(find(map, "r0-1").locked, true);
  assert.equal(find(map, "network").locked, false);
});

test("приложение: уроки только после входа, без ответов на задания и без скриптов", async () => {
  assert.equal((await appLessons(open(null), req("/api/app/lessons?ids=network", ""))).status, 401);
  const text = await (await appLessons(open(USER), req("/api/app/lessons?lang=ru&ids=network"))).text();
  const [x] = JSON.parse(text).lessons;
  assert.doesNotMatch(text, /22-секретный|x\(\)/);
  assert.deepEqual(x.tasks, [{ text: "Порт SSH", hint: "подсказка" }]);
  assert.equal(x.questions[0].options[0].ok, true);
  assert.deepEqual(x.cards, [["SOC", "команда"]]);
});

test("приложение: платный урок без подписки не отдаётся", async () => {
  const r = await appLessons(open(USER, { PAID_ON: "1" }), req("/api/app/lessons?ids=r0-1,network"));
  assert.deepEqual((await r.json()).lessons.map((x) => x.id), ["network"]);
});

test("приложение: чужие коды, лишнее количество, лимит и закрытая академия", async () => {
  assert.equal((await appLessons(open(USER), req("/api/app/lessons?ids=nope"))).status, 400);
  assert.equal((await appLessons(open(USER), req("/api/app/lessons"))).status, 400);
  assert.equal((await appLessons({ DB: db(USER, 121), ACADEMY_OPEN: "1" }, req("/api/app/lessons?ids=network"))).status, 429);
  assert.equal((await appMap({ DB: db(null) }, req("/api/app/map", ""))).status, 403);
  assert.equal((await appLessons({ DB: db(USER) }, req("/api/app/lessons?ids=network"))).status, 403);
});
