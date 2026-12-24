import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lessonPage, mapPage, rightAnswer, splitLesson } from "../functions/_lib/academy.js";
import { LESSONS, LESSON_IDS } from "../functions/_lib/academy-map.js";
import { onRequest as middleware } from "../functions/_middleware.js";
import { sessionCookie, siteBase } from "../functions/_lib/core.js";
import { onRequestPost as answerApi } from "../functions/api/academy.js";
import { onRequestPost as labApi } from "../functions/api/lab.js";
import { runWin } from "../functions/_lib/labwin.js";
import { runLine } from "../functions/_lib/labshell.js";
import { onRequest as adminApi } from "../functions/api/admin/[[path]].js";

const SECRET = "Секретный текст урока";
const db = (session) => ({
  prepare(sql) {
    const q = { bind: () => q, run: async () => ({ meta: { changes: 1 } }),
      all: async () => ({ results: sql.includes("FROM lessons") ? [{ slug: "network", lang: "uz" }] : [] }),
      first: async () => {
        if (sql.includes("FROM lessons")) return { title: "Tarmoq", body: `<p>${SECRET}</p><script>x()</script>` };
        if (sql.includes("sessions")) return session;
        return null;
      } };
    return q;
  },
});
const req = (path, host = "academy.cyberzen.uz", cookie = "") => new Request(`https://${host}${path}`, { headers: { Cookie: cookie } });

test("академия: коды уроков не повторяются, у каждого есть три языка", () => {
  assert.equal(LESSON_IDS.size, LESSONS.length);
  for (const x of LESSONS) for (const l of ["ru", "uz", "en"]) assert.ok(x.title[l], `${x.id} ${l}`);
  assert.ok(LESSON_IDS.has("network") && LESSON_IDS.has("phishing"));
});

test("академия закрыта: гость видит темы без ссылок и заданий, урок закрыт", async () => {
  const env = { DB: db(null) };
  const map = await (await mapPage(env, req("/academy"))).text();
  assert.doesNotMatch(map, /href="\/academy\/|<small>|<code>/);
  for (const id of ["base", "blue", "red", "dfir", "web", "frontend", "backend", "devops"]) assert.match(map, new RegExp(`href="#${id}"[\\s\\S]*id="${id}"`));
  assert.doesNotMatch(map, /name="robots"/); // описание курсов индексируется, уроки — нет
  const r = await lessonPage(env, req("/academy/network"), "network");
  assert.equal(r.status, 403);
  assert.equal((await r.clone().text()).includes('content="noindex"'), true);
  assert.doesNotMatch(await r.text(), new RegExp(SECRET));
});

test("академия открыта: карта видна всем, урок только после входа", async () => {
  const env = { DB: db(null), ACADEMY_OPEN: "1" };
  assert.match(await (await mapPage(env, req("/academy"))).text(), /href="\/academy\/network"/);
  const r = await lessonPage(env, req("/academy/network"), "network");
  assert.equal(r.status, 401);
  assert.doesNotMatch(await r.text(), new RegExp(SECRET));
  assert.equal(r.headers.get("Cache-Control"), "private, no-store");
});

test("академия: локально урок открывается, скрипт из текста вырезан", async () => {
  const r = await lessonPage({ DB: db(null) }, req("/academy/network", "localhost"), "network");
  const html = await r.text();
  assert.equal(r.status, 200);
  assert.match(html, new RegExp(SECRET));
  assert.doesNotMatch(html, /x\(\)/);
});

test("поддомен: главная ведёт в академию, чужие разделы — на основной сайт", async () => {
  const seen = [];
  const run = (url) => middleware({ request: new Request(url), env: {}, waitUntil() {},
    next: async (r) => { seen.push(r ? new URL(r.url).pathname : new URL(url).pathname); return new Response("ok", { headers: { "Content-Type": "text/plain" } }); } });
  const home = await run("https://academy.cyberzen.uz/");
  assert.match(await home.text(), /<h1>CyberZen Academy<\/h1>/);
  await run("https://academy.cyberzen.uz/login");
  await run("https://cyberzen.uz/");
  assert.deepEqual(seen, ["/login", "/"]);
  const away = await run("https://academy.cyberzen.uz/blog/x?a=1");
  assert.equal(away.headers.get("Location"), "https://cyberzen.uz/blog/x?a=1");
});

test("письма: поддомен академии получает свой адрес, чужой хост — нет", () => {
  const env = { SITE_ORIGIN: "https://cyberzen.uz" };
  assert.equal(siteBase(env, req("/")), "https://academy.cyberzen.uz");
  assert.equal(siteBase(env, req("/", "academy.evil.example")), "https://cyberzen.uz");
});

test("админка: урок сохраняется, неизвестный код и язык отклоняются, гостю нельзя", async () => {
  const saved = [];
  const row = { token_hash: "h", csrf: "c", mfa_ok: 1, created_at: Math.floor(Date.now() / 1000), id: 1, email: "boss@example.test", email_verified: 1, totp_enabled: 1 };
  const env = { ADMIN_EMAIL: "boss@example.test", DB: { prepare(sql) {
    let args = [];
    const q = { bind: (...a) => { args = a; return q; }, all: async () => ({ results: [] }),
      first: async () => (sql.includes("sessions") ? row : null),
      run: async () => { if (sql.startsWith("INSERT INTO lessons")) saved.push(args); return { meta: { changes: 1, last_row_id: 7 } }; } };
    return q;
  } } };
  const send = (body, cookie = "__Secure-sid=t") => adminApi({ env, params: { path: ["lessons"] }, request: new Request("https://cyberzen.uz/api/admin/lessons", {
    method: "POST", body: JSON.stringify(body), headers: { Cookie: cookie, Origin: "https://cyberzen.uz", "Content-Type": "application/json", "X-CSRF": "c" } }) });
  const good = { slug: "network", lang: "uz", title: "Tarmoq", body: "<p>x</p>", published: 0 };
  assert.equal((await send(good)).status, 201);
  assert.deepEqual(saved[0].slice(0, 5), ["network", "uz", "Tarmoq", "<p>x</p>", 0]);
  assert.equal((await (await send({ ...good, slug: "nope" })).json()).error, "bad_slug");
  assert.equal((await (await send({ ...good, lang: "de" })).json()).error, "bad_lang");
  assert.equal((await send(good, "")).status, 401);
});

test("урок: викторина и карточки отделяются от текста, вопрос без верного ответа пропускается", () => {
  const x = splitLesson("<p>a [quiz] b</p>\r\n[quiz]\r\n? Q1\r\n+ да\r\n- нет\r\n= потому\r\n? без ответа\r\n- x\r\n- y\r\n[cards]\r\nпорт 22 :: SSH\r\n");
  assert.equal(x.html.trim(), "<p>a [quiz] b</p>");
  assert.deepEqual(x.questions, [{ text: "Q1", options: [{ text: "да", ok: true }, { text: "нет", ok: false }], why: "потому" }]);
  assert.deepEqual(x.cards, [["порт 22", "SSH"]]);
  assert.deepEqual(splitLesson("<p>обычный</p>"), { html: "<p>обычный</p>", cards: [], lab: null, tasks: [], questions: [] });
});

test("урок: пояснения в блоке кода выделяются, команды нет", async () => {
  const env = { DB: db(null) };
  const orig = env.DB.prepare;
  env.DB.prepare = (sql) => (sql.startsWith("SELECT title, body")
    ? { bind: () => ({ first: async () => ({ title: "t", body: "<pre># что делает\nnslookup a.test\n# порты\nss -tulpn</pre>" }) }) }
    : orig(sql));
  const html = await (await lessonPage(env, req("/academy/network", "localhost"), "network")).text();
  assert.match(html, /<pre><span class="ac-note"># что делает<\/span>\nnslookup a\.test\n<span class="ac-note"># порты<\/span>\nss -tulpn<\/pre>/);
});

test("задания: ответы не попадают в страницу, проверка на сервере и только для читателя", async () => {
  const body = "<p>x</p>\n[tasks]\n? Порт SSH?\n= 22\n= двадцать два\n! смотри ss -tulpn\n? без ответа";
  const env = { DB: db(null) };
  const orig = env.DB.prepare;
  env.DB.prepare = (sql) => {
    const q = { bind: () => q, first: async () => ({ count: 1, title: "t", body }) };
    return sql.includes("FROM lessons WHERE slug") || sql.includes("rate_limits") ? q : orig(sql);
  };
  const html = await (await lessonPage(env, req("/academy/network", "localhost"), "network")).text();
  assert.match(html, /Порт SSH\?/);
  assert.doesNotMatch(html, /двадцать два|без ответа/);
  const send = (answer, host = "localhost", origin = `https://${host}`, n = 0) => answerApi({ env, request: new Request(`https://${host}/api/academy`, {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ slug: "network", lang: "uz", n, answer }) }) });
  assert.equal((await (await send(" 22 ")).json()).correct, true);
  assert.equal((await (await send("Двадцать  Два")).json()).correct, true);
  assert.equal((await (await send("23")).json()).correct, false);
  assert.equal((await send("22", "localhost", "https://localhost", 1)).status, 404);
  assert.equal((await send("22", "localhost", "https://evil.example")).status, 403);
  assert.equal((await send("22", "cyberzen.uz")).status, 403);
});

test("терминал: команды читают только лабораторию, root-файлы закрыты, флаг не попадает в страницу", async () => {
  const lab = { user: "ali", host: "web1", sudo: true, out: { "ss -tulpn": "LISTEN 0.0.0.0:4444" },
    files: { "/home/ali/.secret/flag.txt": "CZ{t}", "/etc/shadow": { c: "hash", root: true, m: "-rw-r-----" }, "/var/log/a.log": "from 1.1.1.1\nfrom 2.2.2.2\nfrom 2.2.2.2", "/usr/bin/x": { c: "", m: "-rwsr-xr-x" } } };
  const run = (cmd, cwd = "") => runLine(lab, cwd, cmd).out;
  assert.equal(run("pwd"), "/home/ali");
  assert.equal(run("ls"), "");
  assert.equal(run("ls -a"), ".secret");
  assert.equal(run("cat .secret/flag.txt"), "CZ{t}");
  assert.equal(runLine(lab, "", "cd /var/log").cwd, "/var/log");
  assert.match(run("cat /etc/shadow"), /отказано/);
  assert.equal(run("sudo cat /etc/shadow"), "hash");
  assert.equal(run("grep -oE \"from [0-9.]+\" /var/log/a.log | sort | uniq -c | sort -rn | head -n 1").trim(), "2 from 2.2.2.2");
  assert.equal(run("cat /var/log/a.log /var/log/a.log | sort | uniq -u"), "");
  assert.equal(run("cat .secret/flag.txt | uniq -u"), "CZ{t}");
  assert.equal(run("echo a:b:c | cut -d : -f 2"), "b");
  assert.equal(run("echo a,b,c,d | cut -d, -f1,3-"), "a,c,d");
  assert.equal(run("echo abc | rev"), "cba");
  assert.equal(run("echo 435a | xxd -r -p"), "CZ");
  assert.equal(run("echo CZ | xxd -p"), "435a");
  assert.match(run("echo zz | xxd -r -p"), /шестнадцатеричная/);
  assert.equal(run("find / -perm -4000 -type f 2>/dev/null"), "/usr/bin/x");
  assert.equal(run("ss -tulpn"), "LISTEN 0.0.0.0:4444");
  assert.match(run("grep -E \"(a+)+$\" /var/log/a.log"), /сложный/);
  assert.match(run("rm -rf /"), /не найдена/);

  const body = "<p>x</p>\n[tasks]\n? Flag?\n= CZ{t}\n? Cmd?\n== dpkg -S\n[lab]\n" + JSON.stringify(lab);
  const env = { DB: db(null) };
  const orig = env.DB.prepare;
  env.DB.prepare = (sql) => {
    const q = { bind: () => q, first: async () => ({ count: 1, title: "t", body }) };
    return sql.includes("FROM lessons WHERE slug") || sql.includes("rate_limits") ? q : orig(sql);
  };
  const html = await (await lessonPage(env, req("/academy/network", "localhost"), "network")).text();
  assert.match(html, /class="ac-lab"/);
  assert.doesNotMatch(html, /CZ\{t\}|shadow|4444/);
  const send = (cmd, host = "localhost") => labApi({ env, request: new Request(`https://${host}/api/lab`, {
    method: "POST", headers: { Origin: `https://${host}`, "Content-Type": "application/json" }, body: JSON.stringify({ slug: "network", lang: "uz", cmd, cwd: "" }) }) });
  assert.equal((await (await send("whoami")).json()).out, "ali");
  assert.equal((await send("whoami", "cyberzen.uz")).status, 403);
  const tasks = splitLesson(body).tasks;
  assert.equal(rightAnswer(tasks[1], "dpkg -S"), true);
  assert.equal(rightAnswer(tasks[1], "dpkg -s"), false);
});

test("терминал Windows: пути без учёта регистра, скрытое по -Force, защищённые файлы закрыты", () => {
  const lab = { os: "windows", user: "ali", files: { "C:\\Users\\ali\\a.txt": "one\nTwo", "C:\\Users\\ali\\h.txt": { c: "x", h: true }, "C:\\Windows\\sam": { c: "s", root: true } }, out: { "netstat -ano": "TCP 4444" } };
  const run = (cmd, cwd = "") => runWin(lab, cwd, cmd).out;
  assert.equal(run("cd"), "");
  assert.doesNotMatch(run("dir"), /h\.txt/);
  assert.match(run("Get-ChildItem -Force"), /h\.txt/);
  assert.equal(run("type A.TXT | findstr two"), "Two");
  assert.equal(runWin(lab, "", "cd \\windows").cwd, "C:\\Windows");
  assert.match(run("type C:\\Windows\\sam"), /отказано/);
  assert.equal(run("NETSTAT  -ano | findstr 4444"), "TCP 4444");
  assert.match(run("format c:"), /не найдена/);
});

test("задания: верный ответ пишется в аккаунт, неверный нет; решённое приходит со страницей", async () => {
  const body = "<p>x</p>\n[tasks]\n? Порт SSH?\n= 22";
  const session = { user_id: 7, id: 7, email: "a@example.test", mfa: "none", mfa_state: "none", expires_at: 9999999999 };
  const saved = [];
  const env = { ACADEMY_OPEN: "1", DB: { prepare(sql) {
    let args = [];
    const q = { bind: (...x) => { args = x; return q; },
      run: async () => { if (sql.includes("academy_solved")) saved.push(args.slice(0, 4)); return { meta: { changes: 1 } }; },
      all: async () => ({ results: sql.includes("academy_solved") ? saved.map((x) => ({ n: x[2], answer: x[3] })) : [{ slug: "network", lang: "uz" }] }),
      first: async () => (sql.includes("FROM lessons") ? { title: "t", body } : sql.includes("sessions") ? session : { count: 1 }) };
    return q;
  } } };
  const cookie = "__Secure-sid=abc";
  const send = (answer) => answerApi({ env, request: new Request("https://cyberzen.uz/api/academy", {
    method: "POST", headers: { Origin: "https://cyberzen.uz", "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify({ slug: "network", lang: "uz", n: 0, answer }) }) });
  const page = async () => (await lessonPage(env, req("/academy/network", "cyberzen.uz", cookie), "network")).text();
  assert.equal((await (await send("23")).json()).correct, false);
  assert.equal(saved.length, 0);
  assert.doesNotMatch(await page(), /ac-task ok/);
  assert.equal((await (await send(" 22 ")).json()).correct, true);
  assert.deepEqual(saved, [[7, "network", 0, "22"]]);
  const html = await page();
  assert.match(html, /data-account="1"/);
  assert.match(html, /class="ac-task ok"[\s\S]*value="22" readonly/);

  // перенос старой отметки без ответа: обычному пользователю нельзя
  saved.length = 0;
  const claim = await answerApi({ env, request: new Request("https://cyberzen.uz/api/academy", {
    method: "POST", headers: { Origin: "https://cyberzen.uz", "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify({ slug: "network", lang: "uz", n: 0, claim: true }) }) });
  assert.equal(claim.status, 400);
  assert.equal(saved.length, 0);
});

test("карта: пройденный урок с галочкой, начатый со счётом, гостю отметок нет", async () => {
  const session = { id: 7, email: "a@example.test", mfa_ok: 0, created_at: 9999999999 };
  const env = { ACADEMY_OPEN: "1", DB: { prepare(sql) {
    const q = { bind: () => q,
      first: async () => (sql.includes("sessions") ? session : null),
      all: async () => ({ results: sql.startsWith("SELECT lesson, n") ? [{ lesson: "network", n: 0 }, { lesson: "logs", n: 0 }]
        : sql.startsWith("SELECT slug, body") ? [{ slug: "network", body: "[tasks]\n? a\n= 1" }, { slug: "logs", body: "[tasks]\n? a\n= 1\n? b\n= 2" }]
        : [{ slug: "network", lang: "uz" }, { slug: "logs", lang: "uz" }] }) };
    return q;
  } } };
  const map = async (cookie) => (await mapPage(env, req("/academy", "cyberzen.uz", cookie))).text();
  const mine = await map("__Secure-sid=abc");
  assert.match(mine, /href="\/academy\/network">[^<]*<\/a><\/span><span class="ac-prog ac-done" role="img" aria-label="100%"><i class="on"><\/i><b>/);
  assert.match(mine, /href="\/academy\/logs">[^<]*<\/a><\/span><span class="ac-prog" role="img" aria-label="50%"><i class="on"><\/i><i><\/i><b>/);
  assert.doesNotMatch(await map(""), /ac-prog/);
});

test("платный раздел: Red team закрыт всем, кроме владельца", async () => {
  const session = { id: 7, email: "a@example.test", mfa_ok: 0, created_at: 9999999999 };
  const body = "<p>secret-red</p>\n[tasks]\n? a\n= 1\n[lab]\n{\"files\":{}}";
  const env = { ACADEMY_OPEN: "1", PAID_ON: "1", DB: { prepare(sql) {
    const q = { bind: () => q, run: async () => ({ meta: { changes: 1 } }),
      first: async () => (sql.includes("sessions") ? session : sql.includes("FROM lessons") ? { title: "t", body } : { count: 1 }),
      all: async () => ({ results: sql.startsWith("SELECT slug, lang") ? [{ slug: "r0-1", lang: "uz" }] : [] }) };
    return q;
  } } };
  const cookie = "__Secure-sid=abc";
  const page = await lessonPage(env, req("/academy/r0-1", "cyberzen.uz", cookie), "r0-1");
  assert.equal(page.status, 403);
  assert.doesNotMatch(await page.text(), /secret-red/);
  const map = await (await mapPage(env, req("/academy", "cyberzen.uz", cookie))).text();
  assert.doesNotMatch(map, /href="\/academy\/r0-1"/);
  const red = map.slice(map.indexOf('id="red"'), map.indexOf('id="dfir"'));
  assert.match(red, /ac-lock/);
  // виден только один урок: бесплатный пробный r2-1
  assert.equal(red.match(/<li/g)?.length, 1);
  assert.match(red, /Injection/);
  assert.doesNotMatch(red, /Broken Access/);
  assert.match(await (await mapPage(env, req("/academy", "localhost"))).text(), /href="\/academy\/r0-1"/);
  const post = (handler, path, data) => handler({ env, request: new Request(`https://cyberzen.uz${path}`, {
    method: "POST", headers: { Origin: "https://cyberzen.uz", "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(data) }) });
  assert.equal((await post(answerApi, "/api/academy", { slug: "r0-1", lang: "uz", n: 0, answer: "1" })).status, 403);
  assert.equal((await post(labApi, "/api/lab", { slug: "r0-1", lang: "uz", cmd: "ls", cwd: "" })).status, 403);
  assert.equal((await lessonPage(env, req("/academy/r0-1", "localhost"), "r0-1")).status, 200);
});

test("академия и подписка переезжают на поддомен, вход общий", async () => {
  const run = async (url, init) => (await middleware({ request: new Request(url, init), env: {}, waitUntil() {},
    next: async () => new Response("ok", { headers: { "Content-Type": "text/plain" } }) }));
  const where = async (url, init) => (await run(url, init)).headers.get("Location");
  assert.equal(await where("https://cyberzen.uz/academy"), "https://academy.cyberzen.uz/");
  assert.equal(await where("https://cyberzen.uz/academy/r2-1?x=1"), "https://academy.cyberzen.uz/academy/r2-1?x=1");
  assert.equal(await where("https://www.cyberzen.uz/obuna"), "https://academy.cyberzen.uz/obuna");
  assert.equal(await where("https://academy.cyberzen.uz/academy"), "/");
  assert.equal(await where("https://academy.cyberzen.uz/obuna"), null);
  assert.equal(await where("http://localhost/academy"), null);
  assert.equal(await where("https://academy.cyberzen.uz/cyphern", { headers: { "Sec-Fetch-Dest": "empty" } }), null);
  assert.equal(await where("https://academy.cyberzen.uz/cyphern"), "https://cyberzen.uz/cyphern");
  for (const host of ["cyberzen.uz", "academy.cyberzen.uz"]) {
    assert.match(sessionCookie(req("/", host), "t", 60), /^__Secure-sid=t; .*Domain=cyberzen\.uz/);
  }
  assert.match(sessionCookie(req("/", "preview.pages.dev"), "t", 60), /^__Host-sid=t; (?!.*Domain)/);
});

test("Tab в терминале дописывает команды, файлы и папки", async () => {
  const code = readFileSync(new URL("../assets/js/academy-lab.js", import.meta.url), "utf8");
  const open = (os, lab, run) => {
    const printed = [], keys = [];
    const input = { value: "", selectionStart: null, setSelectionRange() {}, addEventListener: (type, fn) => type === "keydown" && keys.push(fn) };
    const prompt = {};
    const form = { querySelector: (s) => (s === "input" ? input : prompt), addEventListener() {} };
    const out = { append: (d) => printed.push(d.textContent) };
    const box = { dataset: { os, lesson: "x", labLang: "ru", user: "student", host: "lab", error: "ошибка" }, querySelector: (s) => (s === "form" ? form : out) };
    const document = { querySelector: () => box, createElement: () => ({}) };
    const fetch = async (_, init) => { const b = JSON.parse(init.body); return { json: async () => ({ ...run(lab, b.cwd, b.cmd, "ru"), ok: true }) }; };
    new Function("document", "fetch", code)(document, fetch);
    const tab = async (value) => {
      input.value = value;
      for (const fn of keys) await fn({ key: "Tab", shiftKey: false, preventDefault() {} });
      return input.value;
    };
    return { tab, printed };
  };
  const linux = open("", { files: { "/home/student/notes.txt": "a", "/home/student/.secret": "b", "/home/student/logs/auth.log": "c", "/home/student/logs/app.log": "d", "/home/student/my file.txt": "e" } }, runLine);
  assert.equal(await linux.tab("who"), "whoami ");
  assert.equal(await linux.tab("cat no"), "cat notes.txt ");
  assert.equal(await linux.tab("cat .s"), "cat .secret ");
  assert.equal(await linux.tab("cd lo"), "cd logs/");
  assert.equal(await linux.tab("cat logs/au"), "cat logs/auth.log ");
  assert.equal(await linux.tab("cat logs/a"), "cat logs/a");
  assert.match(linux.printed.at(-1), /app\.log  auth\.log/);
  assert.equal(await linux.tab("cat my"), 'cat "my file.txt" ');
  assert.equal(await linux.tab("cat notes.txt | gr"), "cat notes.txt | grep ");

  const win = open("windows", { files: { "C:\\Users\\student\\Documents\\report.txt": "a" } }, runWin);
  assert.equal(await win.tab("get-chi"), "Get-ChildItem ");
  assert.equal(await win.tab("cd doc"), "cd Documents\\");
  assert.equal(await win.tab("type Documents\\rep"), "type Documents\\report.txt ");
});
