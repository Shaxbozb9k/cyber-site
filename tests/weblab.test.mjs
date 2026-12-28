import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import worker, { LABS, login } from "../labs/worker.js";
import { onRequestPost as start } from "../functions/api/weblab.js";
import { onRequestPost as check } from "../functions/api/academy.js";
import { sanitize } from "../functions/_lib/render.js";
import { paidLesson } from "../functions/_lib/pay.js";
import { rightAnswer, splitLesson } from "../functions/_lib/academy.js";

const BODY = '<p>x</p>\n[tasks]\n? флаг\n= @lab:sqli\n[lab]\n{"web": "sqli"}\n';

function db() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("CREATE TABLE lessons (slug, lang, body, published); CREATE TABLE academy_solved (user_id, lesson, n, answer, solved_at, UNIQUE (user_id, lesson, n));");
  raw.exec(readFileSync("migrations/0017_lab_instances.sql", "utf8"));
  raw.exec(readFileSync("migrations/0018_lab_holder.sql", "utf8"));
  raw.prepare("INSERT INTO lessons VALUES ('r2-1', 'ru', ?, 1), ('r2-2', 'ru', ?, 1)").run(BODY, BODY);
  let uid = 7;
  const stub = (row) => ({ bind() { return this; }, first: async () => row, run: async () => ({ meta: { changes: 1 } }), all: async () => ({ results: [] }) });
  const prepare = (sql) => {
    // вход, лимиты и прочие служебные таблицы здесь заменены заглушкой
    if (sql.includes("sessions")) return stub({ id: uid, email: "a@example.test", mfa_ok: 0, created_at: 9999999999 });
    if (!/lessons|lab_instances|academy_solved/.test(sql)) return stub({ count: 1 });
    let args = [];
    const st = raw.prepare(sql.replace(/\?(\d+)/g, ":p$1"));
    const named = () => Object.fromEntries(args.map((v, i) => [`p${i + 1}`, v]).filter(([k]) => new RegExp(`\\?${k.slice(1)}(?!\\d)`).test(sql)));
    return { bind(...a) { args = a; return this; }, first: async () => st.get(named()) || null, run: async () => ({ meta: st.run(named()) }), all: async () => ({ results: st.all(named()) }) };
  };
  return { raw, prepare, batch: async (list) => Promise.all(list.map((x) => x.run())), as: (n) => { uid = n; } };
}

const post = (handler, env, body) => handler({ env, request: new Request("https://cyberzen.uz/api/x", { method: "POST",
  headers: { Origin: "https://cyberzen.uz", "Content-Type": "application/json", Cookie: "__Secure-sid=abc" }, body: JSON.stringify(body) }) });

test("SQL-инъекция: проходят приёмы из урока, обычные данные нет", () => {
  for (const ok of ["admin@cz-shop.lab'--", "' or 1=1--", "' OR true --", "x' or 'a'='a'--"]) assert.equal(login(ok, "x").ok, true, ok);
  for (const no of ["admin@cz-shop.lab", "' or 1=2--", "jane@cz-shop.lab'--", "' or '1'='1"]) assert.equal(login(no, "x").ok, false, no);
  assert.match(login("'", "x").error, /SQLITE_ERROR/);
});

test("r2-1 бесплатный, остальной Red team платный", () => {
  assert.equal(paidLesson({}, "r2-1"), false);
  assert.equal(paidLesson({}, "r2-2"), true);
  assert.equal(paidLesson({}, "r0-1"), true);
  assert.equal(rightAnswer({ answers: ["@lab:sqli"] }, "@lab:sqli"), false);
});

test("лаборатория: личный адрес и флаг, чужой флаг не засчитывается, старая закрывается", async () => {
  const DB = db(), env = { DB, ACADEMY_OPEN: "1", PAID_ON: "1" };
  assert.equal((await post(start, env, { slug: "r2-2", lang: "ru" })).status, 403);
  const first = await (await post(start, env, { slug: "r2-1", lang: "ru" })).json();
  assert.match(first.url, /^https:\/\/[0-9a-f]{32}\.cyberzen\.website\/$/);
  const flag = DB.raw.prepare("SELECT flag FROM lab_instances").get().flag;
  // первый заход привязывает ссылку: дальше нужна метка этого браузера
  const visit = (url, init, cookie = "") => worker.fetch(new Request(url, { ...init, headers: { Cookie: cookie } }), { DB });
  const hello = await visit(first.url);
  const mine = hello.headers.get("Set-Cookie").split(";")[0];
  assert.equal(hello.status, 200);
  assert.equal((await visit(first.url)).status, 403);
  assert.equal((await visit(first.url, {}, "__Host-lab=other")).status, 403);
  const open = (url, init) => visit(url, init, mine);
  const won = await (await open(first.url + "login", { method: "POST", body: new URLSearchParams({ email: "' or 1=1--", password: "x" }) })).text();
  assert.ok(won.includes(flag));
  const lost = await (await open(first.url + "login", { method: "POST", body: new URLSearchParams({ email: "<script>'", password: "x" }) })).text();
  assert.ok(!lost.includes("<script>") && !lost.includes(flag));
  DB.as(8);
  assert.equal((await (await post(check, env, { slug: "r2-1", lang: "ru", n: 0, answer: flag })).json()).correct, false);
  DB.as(7);
  const right = async (answer) => (await (await post(check, env, { slug: "r2-1", lang: "ru", n: 0, answer })).json()).correct;
  await post(start, env, { slug: "r2-1", lang: "ru" });
  // новый запуск: старый адрес закрыт, старый флаг не принимается, новый принимается
  assert.equal((await open(first.url)).status, 404);
  assert.equal(await right(flag), false);
  const next = DB.raw.prepare("SELECT flag FROM lab_instances WHERE flag != ?").get(flag).flag;
  assert.equal(await right(next), true);
});

test("урок r2-1: задания и лаборатория читаются на трёх языках", { skip: !existsSync("tmp/academy/red_2_1.sql") }, () => {
  const raw = new DatabaseSync(":memory:");
  raw.exec("CREATE TABLE lessons (slug, lang, title, body, published, created_at, updated_at);");
  raw.exec(readFileSync("tmp/academy/red_2_1.sql", "utf8"));
  const rows = raw.prepare("SELECT body FROM lessons").all();
  assert.equal(rows.length, 3);
  for (const r of rows) {
    const x = splitLesson(r.body);
    assert.deepEqual([x.lab.web, x.tasks.length, x.questions.length], ["sqli", 2, 2]);
    assert.equal(x.tasks[1].answers[0], "@lab:sqli");
  }
});

test("каждая лаборатория решается своим приёмом, а на главной флага нет", async () => {
  const admin = "admin@cz-shop.lab";
  const solve = {
    sqli: ["/login", { email: "' or 1=1--", password: "x" }],
    basket: ["/basket/1"],
    weakpass: ["/login", { email: admin, password: "admin123" }],
    domxss: ["/?q=" + encodeURIComponent('<iframe src="javascript:alert(`xss`)">')],
    ftp: ["/ftp/acquisitions.md"],
    zero: ["/feedback", { comment: "x", rating: "0" }],
    errors: ["/rest/abc"],
    component: ["/ftp/package.json.bak%2500.md"],
    crypto: ["/login", { email: admin, password: "admin123" }],
    soc: ["/triage", [["a", "2"], ["a", "4"], ["ip", "203.0.113.45"]]],
    siem: ["/report", { ip: "198.51.100.23", file: "customers.sql" }],
    mail: ["/report", { id: "3", domain: "cz-sh0p.help" }],
  };
  // portal (цель экзамена) проверяется отдельным тестом ниже
  assert.deepEqual(Object.keys(solve).sort(), Object.keys(LABS).filter((k) => k !== "portal").sort());
  const flag = "CZ{test}";
  const run = async (kind, path, data) => {
    const request = new Request(`https://x.test${path}`, data ? { method: "POST", body: new URLSearchParams(data) } : undefined);
    return (await LABS[kind](request, new URL(request.url), flag)).text();
  };
  for (const [kind, [path, data]] of Object.entries(solve)) {
    assert.ok((await run(kind, path, data)).includes(flag), kind);
    assert.ok(!(await run(kind, "/")).includes(flag), kind + " home");
  }
  // без ссылки на вход лабораторию не пройти
  for (const kind of ["sqli", "weakpass"]) assert.match(await run(kind, "/"), /href="\/login"/);
  assert.ok(!(await run("zero", "/feedback", { comment: "x", rating: "5" })).includes(flag));
  assert.ok(!(await run("domxss", "/?q=hello")).includes(flag));
  const shown = (await run("crypto", "/")).match(/<pre>([^<]+)<\/pre>/)[1];
  assert.equal(JSON.parse(atob(shown)).password, createHash("md5").update("admin123").digest("hex"));
});

test("в уроках показываются только свои картинки", () => {
  assert.equal(sanitize('<img src="/assets/lessons/a-1.svg" alt="x" onerror="alert(1)">'), '<img src="/assets/lessons/a-1.svg" alt="x" loading="lazy">');
  for (const ext of ["png", "jpg", "webp"]) assert.equal(sanitize(`<img src="/assets/lessons/a-1.${ext}" alt="x">`), `<img src="/assets/lessons/a-1.${ext}" alt="x" loading="lazy">`);
  for (const bad of ['<img src="/assets/lessons/a.html">', '<img src="https://evil.example/a.svg">', '<img src="/assets/lessons/../../a.svg">', '<img src=x onerror=alert(1)>']) assert.equal(sanitize(bad), "");
});

test("веб-цель экзамена: путь из пяти шагов, без каждого шага дальше не пройти", async () => {
  const cfg = { title: "Shop", goods: ["a"], about: "x", robots: ["/old"], js: "/s.js", api: "/api/p/", reset: "/recover", desk: "/desk", file: "/desk/get",
    people: [{ id: 1, email: "a@x.lab" }, { id: 2, email: "b@x.lab", target: true }], base: "/srv/desk/reports", reports: { "r1.txt": "note" },
    secret: "/srv/desk/config/desk.env", secretText: "PASS=__FLAG__" };
  const env = { DB: { prepare: () => ({ first: async () => ({ data: JSON.stringify({ web: cfg }) }) }) } };
  const flag = "Cz-secret$&";
  const hit = (path, init = {}, cookie = "") => {
    const url = new URL(`https://lab.example${path}`);
    return LABS.portal(new Request(url, { ...init, headers: { Cookie: cookie } }), url, flag, env);
  };
  const recover = (email, token) => hit("/recover", { method: "POST", body: new URLSearchParams({ email, token, password: "secret123" }) });
  assert.match(await (await hit("/")).text(), /\/s\.js/);
  assert.match(await (await hit("/s.js")).text(), /\/api\/p\//);
  const old = (await (await hit("/api/p/1")).json()).recovery_token;
  const card = await (await hit("/api/p/2")).json();
  assert.ok(card.recovery_token && !("target" in card));
  assert.equal((await recover("b@x.lab", old)).status, 403);
  assert.equal((await hit("/desk")).status, 403);
  assert.equal((await hit("/desk", {}, "desk=1")).status, 403);
  const ok = await recover("b@x.lab", card.recovery_token);
  const cookie = ok.headers.get("Set-Cookie").split(";")[0];
  assert.equal((await hit("/desk", {}, cookie)).status, 200);
  const get = async (name) => (await hit(`/desk/get?file=${encodeURIComponent(name)}`, {}, cookie)).text();
  assert.equal(await get("r1.txt"), "note");
  // обычный обход вырезается фильтром, удвоенный проходит
  assert.ok(!(await get("../config/desk.env")).includes(flag));
  assert.equal(await get("....//config/desk.env"), `PASS=${flag}`);
});
