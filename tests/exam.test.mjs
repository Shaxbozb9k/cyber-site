// Экзамен и сертификат на настоящих SQL-запросах (node:sqlite) с маленьким выдуманным сценарием.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { onRequestPost as api } from "../functions/api/exam.js";
import { certPage, examPage } from "../functions/_lib/exampage.js";
import { answerOk, certId, cleanName, expiry, fill, values } from "../functions/_lib/exam.js";
import { onRequestPost as bot } from "../functions/api/exambot.js";
import { hookSecret } from "../functions/_lib/exambot.js";
import { removeUserRows } from "../functions/_lib/tgactions.js";

const three = (v) => ({ ru: v, uz: v, en: v });
const DATA = {
  lists: { users: ["karim", "nodira", "sardor", "aziza"] },
  vars: { IP: { type: "ip", net: "203.0.113" }, U1: { type: "pick", list: "users", i: 0 }, U2: { type: "pick", list: "users", i: 1 }, PW: { type: "password" }, F: { type: "flag" } },
  start: "analyst@soc",
  hosts: {
    "analyst@soc": { files: { "/home/analyst/auth.log": "ok from {{IP}} user={{U1}}\nssh pass {{b64:PW}}" } },
    "root@db": { password: "{{PW}}", files: { "/root/flag.txt": "{{F}}" } },
  },
  intro: three("Взлом {{U1}}"),
  tasks: [
    ...Array.from({ length: 8 }, (_, i) => ({ text: three(`Q${i}`), answer: "{{IP}}" })),
    { text: three("web"), answer: "{{F}}", web: "sqli", unlock: three("пароль {{PW}}") },
    { text: three("last"), answer: "{{U1}}" },
  ],
};

function db() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("CREATE TABLE lessons (slug, lang, body, published); CREATE TABLE academy_solved (user_id, lesson, n, answer, solved_at); CREATE TABLE settings (key, value);");
  for (const m of ["0017_lab_instances", "0018_lab_holder", "0019_exam", "0020_exam_leaves", "0021_exam_report", "0022_exam_weight"]) raw.exec(readFileSync(`migrations/${m}.sql`, "utf8"));
  raw.prepare("INSERT INTO exams VALUES ('blue', ?, 0)").run(JSON.stringify(DATA));
  raw.prepare("INSERT INTO lessons VALUES ('b1-intro', 'ru', ?, 1)").run("<p>x</p>\n[tasks]\n? q\n= a\n");
  let uid = 7;
  const stub = (row) => ({ bind() { return this; }, first: async () => row, run: async () => ({ meta: { changes: 1 } }), all: async () => ({ results: [] }) });
  const prepare = (sql) => {
    if (sql.includes("sessions")) return stub({ id: uid, email: "a@example.test", mfa_ok: 0, created_at: 9999999999 });
    if (sql.includes("payments")) return stub({ until: 9999999999 });
    if (!/lessons|lab_instances|academy_solved|exam|certificates|settings/.test(sql)) return stub({ count: 1 });
    let args = [];
    const st = raw.prepare(sql.replace(/\?(\d+)/g, ":p$1"));
    const named = () => Object.fromEntries(args.map((v, i) => [`p${i + 1}`, v]).filter(([k]) => new RegExp(`\\?${k.slice(1)}(?!\\d)`).test(sql)));
    return { bind(...a) { args = a; return this; }, first: async () => st.get(named()) || null, run: async () => ({ meta: st.run(named()) }), all: async () => ({ results: st.all(named()) }) };
  };
  return { raw, prepare, batch: async (list) => Promise.all(list.map((x) => x.run())), as: (n) => { uid = n; } };
}

const headers = { Origin: "https://cyberzen.uz", "Content-Type": "application/json", Cookie: "__Secure-sid=abc; cz_lang=ru" };
const post = async (env, body) => (await api({ env, request: new Request("https://cyberzen.uz/api/exam", { method: "POST", headers, body: JSON.stringify({ track: "blue", lang: "ru", ...body }) }) })).json();
const get = (path) => new Request(`https://cyberzen.uz${path}`, { headers });
const solveCourse = (DB, uid) => DB.raw.prepare("INSERT INTO academy_solved VALUES (?, 'b1-intro', 0, 'a', 0)").run(uid);
const attempt = (DB) => DB.raw.prepare("SELECT * FROM exam_attempts ORDER BY id DESC").get();

test("экзамен: значения личные, разные списки выборки не повторяются", async () => {
  const a = await values("a".repeat(64), DATA), b = await values("b".repeat(64), DATA);
  assert.deepEqual(a, await values("a".repeat(64), DATA));
  assert.notEqual(a.PW, b.PW);
  assert.notEqual(a.F, b.F);
  assert.notEqual(a.U1, a.U2);
  assert.match(a.F, /^CZ\{[0-9a-f]{32}\}$/);
  assert.equal(fill("{{b64:PW}} {{NO}}", a), `${btoa(a.PW)} {{NO}}`);
  assert.ok(answerOk({ answer: "{{U1}}" }, `  ${a.U1.toUpperCase()} `, a));
  assert.equal(fill("{{hex:U1}}", { U1: "ab" }), "6162");
  const two = ["{{U1}}", "{{U2}}"], set = { type: "set", answer: two }, order = { type: "order", answer: two };
  assert.ok(answerOk(set, `${a.U2}, ${a.U1}`, a));
  assert.ok(answerOk(order, `${a.U1} -> ${a.U2}`, a));
  for (const bad of [`${a.U2}, ${a.U1}`, a.U1, `${a.U1}, ${a.U2}, x`]) assert.ok(!answerOk(order, bad, a), bad);
  assert.ok(!answerOk(set, `${a.U1}, ${a.U1}`, a));
});

test("экзамен: без пройденного курса не начать, два клика дают одну попытку", async () => {
  const DB = db(), env = { DB, ACADEMY_OPEN: "1" };
  assert.equal((await post(env, { action: "start" })).error, "course");
  assert.equal((await post(env, { action: "cmd", cmd: "ls", cwd: "", session: "analyst@soc" })).error, "no_attempt");
  assert.match(await (await examPage(env, get("/academy/exam/blue"), "blue")).text(), /0 \/ 1/);
  // урок без приставки b тоже входит в курс Blue team
  DB.raw.prepare("INSERT INTO lessons VALUES ('phishing', 'ru', ?, 1)").run("<p>x</p>\n[tasks]\n? q\n= a\n");
  solveCourse(DB, 7);
  assert.equal((await post(env, { action: "start" })).error, "course");
  DB.raw.prepare("INSERT INTO academy_solved VALUES (7, 'phishing', 0, 'a', 0)").run();
  await Promise.all([post(env, { action: "start" }), post(env, { action: "start" })]);
  assert.equal(DB.raw.prepare("SELECT count(*) c FROM exam_attempts").get().c, 1);
  const html = await (await examPage(env, get("/academy/exam/blue"), "blue")).text();
  const vals = await values(attempt(DB).seed, DATA);
  // ни пароль, ни ответы на странице не появляются до решения
  assert.ok(!html.includes(vals.PW) && !html.includes(vals.F) && !html.includes(vals.IP));
});

test("экзамен: переход на другую учётку только с паролем, подделать session нельзя", async () => {
  const DB = db(), env = { DB, ACADEMY_OPEN: "1" };
  solveCourse(DB, 7);
  await post(env, { action: "start" });
  const vals = await values(attempt(DB).seed, DATA);
  const run = (cmd, session = "analyst@soc", cwd = "") => post(env, { action: "cmd", cmd, cwd, session });
  assert.ok((await run("cat auth.log")).out.includes(vals.IP));
  // учётка не открыта: сервер возвращает на стартовую
  assert.equal((await run("cat /root/flag.txt", "root@db")).session, "analyst@soc");
  assert.match((await run("ssh root@db")).out, /sshpass/);
  assert.match((await run("sshpass -p wrong ssh root@db")).out, /denied/);
  assert.match((await run("sshpass -p x ssh constructor@x")).out, /refused/);
  const moved = await run(`sshpass -p '${vals.PW}' ssh root@db`);
  assert.deepEqual([moved.session, moved.cwd], ["root@db", "/root"]);
  assert.equal((await run("cat flag.txt", "root@db", "/root")).out, vals.F);
  assert.equal((await run("exit", "root@db", "/root")).session, "analyst@soc");
});

test("экзамен: лимит ответов, веб-флаг, сдача с 70, отчёт, проверка и сертификат с неизменным именем", async () => {
  const DB = db(), env = { DB, ACADEMY_OPEN: "1" };
  solveCourse(DB, 7);
  await post(env, { action: "start" });
  const vals = await values(attempt(DB).seed, DATA);
  assert.equal((await post(env, { action: "name", first: "Ali", last: "Valiyev" })).error, "not_passed");
  for (let left = 2; left >= 0; left--) assert.equal((await post(env, { action: "answer", n: 9, answer: "no" })).left, left);
  assert.equal((await post(env, { action: "answer", n: 9, answer: vals.U1 })).correct, false);
  assert.match((await post(env, { action: "web", n: 8 })).url, /cyberzen\.website/);
  assert.equal(DB.raw.prepare("SELECT flag FROM lab_instances").get().flag, vals.F);
  for (let n = 0; n < 6; n++) await post(env, { action: "answer", n, answer: vals.IP });
  // 60 баллов и пустой отчёт завершить можно было бы; 70 без отчёта — нельзя
  assert.equal((await post(env, { action: "answer", n: 8, answer: vals.F })).score, 70);
  assert.equal((await post(env, { action: "finish", report: "мало" })).error, "report_short");
  assert.ok((await (await examPage(env, get("/academy/exam/blue"), "blue")).text()).includes(`пароль ${vals.PW}`));
  const report = "<b>шаг</b> ".repeat(40);
  assert.equal((await post(env, { action: "draft", report })).ok, true);
  assert.match(await (await examPage(env, get("/academy/exam/blue"), "blue")).text(), /&#60;b&#62;|&lt;b&gt;/);
  const tg = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => (tg.push([String(url).split("/").pop(), JSON.parse(init.body)]), new Response('{"ok":true}'));
  Object.assign(env, { EXAM_BOT_TOKEN: "t", OWNER_CHAT_ID: "5", SITE_ORIGIN: "https://cyberzen.uz" });
  try {
    assert.equal((await post(env, { action: "finish", report })).ok, true);
    const sent = tg.filter(([m]) => m === "sendMessage");
    assert.equal(sent.length, 1);
    assert.match(sent[0][1].text, /балл 70\/100/);
    assert.ok(!sent[0][1].parse_mode);
    assert.equal(tg.find(([m]) => m === "setWebhook")[1].url, "https://cyberzen.uz/api/exambot");
    // пока отчёт не проверен: ни имени, ни новой попытки
    assert.equal((await post(env, { action: "name", first: "Ali", last: "Valiyev" })).error, "not_passed");
    assert.equal((await post(env, { action: "start" })).error, "pending");
    const secret = await hookSecret(env);
    const press = async (data, from = 5, key = secret) => (await bot({ env, request: new Request("https://cyberzen.uz/api/exambot", { method: "POST",
      headers: { "X-Telegram-Bot-Api-Secret-Token": key }, body: JSON.stringify({ callback_query: { id: "c", data, from: { id: from }, message: { message_id: 1, chat: { id: from } } } }) }) })).status;
    const id = attempt(DB).id;
    assert.equal(await press(`ex:ok:${id}`, 5, "wrong"), 401);
    await press(`ex:ok:${id}`, 6);
    assert.equal(attempt(DB).review, "wait");
    await press(`ex:ok:${id}`);
    await press(`ex:no:${id}`);
    assert.deepEqual([attempt(DB).review, !!attempt(DB).passed_at], ["ok", true]);
  } finally {
    globalThis.fetch = real;
  }
  assert.equal((await post(env, { action: "name", first: "<b>", last: "x" })).error, "bad_name");
  const { id } = await post(env, { action: "name", first: "Ali", last: "Valiyev" });
  assert.match(id, /^[A-HJ-NP-Z]{2}\d{7}-[A-HJ-NP-Z]{2}$/);
  assert.equal((await post(env, { action: "name", first: "Other", last: "Name" })).error, "not_passed");
  assert.equal(DB.raw.prepare("SELECT name FROM certificates").get().name, "Ali Valiyev");

  DB.raw.prepare("INSERT INTO settings VALUES ('cert_sign', ?)").run(JSON.stringify({ name: "Test Director", image: "data:image/png;base64,AAAA" }));
  const page = await certPage(env, get(`/cert/${id}?lang=en`), id);
  const html = await page.text();
  assert.equal(page.status, 200);
  for (const part of ["Ali Valiyev", "BLUE TEAM", `№ ${id}`, "Test Director", "data:image/png;base64,AAAA", "<svg", "VALID", "SCORE 70/100"]) assert.ok(html.includes(part), part);
  assert.equal((await certPage(env, get("/cert/AA0000000-AA"), "AA0000000-AA")).status, 404);
  assert.equal((await certPage(env, get("/cert/x"), "<script>")).status, 404);
});

test("экзамен: после срока ответы не принимаются, третья попытка через 30 дней", async () => {
  const DB = db(), env = { DB, ACADEMY_OPEN: "1" };
  solveCourse(DB, 7);
  const end = () => DB.raw.prepare("UPDATE exam_attempts SET ends_at = strftime('%s','now') - 1").run();
  await post(env, { action: "start" });
  end();
  assert.equal((await post(env, { action: "answer", n: 0, answer: "x" })).error, "no_attempt");
  assert.equal((await post(env, { action: "start" })).ok, true);
  end();
  assert.equal((await post(env, { action: "start" })).error, "wait");
  DB.raw.prepare("UPDATE exam_attempts SET ends_at = ends_at - 31 * 86400").run();
  assert.equal((await post(env, { action: "start" })).ok, true);
  assert.equal(DB.raw.prepare("SELECT count(DISTINCT seed) c FROM exam_attempts").get().c, 3);
});

test("сертификат: имя, номер и срок 4 года", () => {
  assert.equal(cleanName("  Oʻgʻil  "), "O'g'il");
  assert.equal(cleanName("Володя"), "Володя");
  for (const bad of ["a", "1van", "x".repeat(50), "<img>", ""]) assert.equal(cleanName(bad), null, bad);
  assert.notEqual(certId(), certId());
  for (let i = 0; i < 200; i++) assert.match(certId(), /^[A-HJ-NP-Z]{2}\d{7}-[A-HJ-NP-Z]{2}$/);
  assert.equal(new Date(expiry(Date.UTC(2026, 11, 20) / 1000) * 1000).toISOString().slice(0, 10), "2030-12-20");
});

test("экзамен: первый уход со страницы — предупреждение, второй закрывает попытку", async () => {
  const DB = db(), env = { DB, ACADEMY_OPEN: "1" };
  solveCourse(DB, 7);
  await post(env, { action: "start" });
  // пока не пройдена веб-цель и не было ssh, открывать соседнюю вкладку можно
  assert.equal((await post(env, { action: "leave" })).leaves, 0);
  DB.raw.prepare("UPDATE exam_attempts SET hosts = '[\"root@db\"]'").run();
  const first = await post(env, { action: "leave" });
  assert.deepEqual([first.leaves, first.blocked], [1, false]);
  assert.match(await (await examPage(env, get("/academy/exam/blue"), "blue")).text(), /class="ex-warn" role="alert">/);
  const second = await post(env, { action: "leave" });
  assert.deepEqual([second.leaves, second.blocked], [2, true]);
  assert.equal((await post(env, { action: "cmd", cmd: "ls", cwd: "", session: "analyst@soc" })).error, "no_attempt");
  assert.match(await (await examPage(env, get("/academy/exam/blue"), "blue")).text(), /дважды ушёл/);
  // сданную попытку уходы не трогают
  await post(env, { action: "start" });
  DB.raw.prepare("UPDATE exam_attempts SET hosts = '[\"root@db\"]', passed_at = 1 WHERE ends_at > strftime('%s','now')").run();
  assert.equal((await post(env, { action: "leave" })).leaves, 0);
  assert.equal(attempt(DB).leaves, 0);
});

test("экзамен: ниже 70 — не сдал; по истечении времени попытка закрывается сама", async () => {
  const DB = db(), env = { DB, ACADEMY_OPEN: "1" };
  solveCourse(DB, 7);
  await post(env, { action: "start" });
  const vals = await values(attempt(DB).seed, DATA);
  for (let n = 0; n < 6; n++) await post(env, { action: "answer", n, answer: vals.IP });
  await post(env, { action: "draft", report: "x".repeat(300) });
  DB.raw.prepare("UPDATE exam_attempts SET ends_at = strftime('%s','now') - 1").run();
  assert.match(await (await examPage(env, get("/academy/exam/blue"), "blue")).text(), /60 \/ 100 — не сдано: меньше 70/);
  assert.deepEqual([attempt(DB).score, attempt(DB).review, attempt(DB).passed_at], [60, null, null]);
  assert.equal((await post(env, { action: "name", first: "Ali", last: "Valiyev" })).error, "not_passed");
});
