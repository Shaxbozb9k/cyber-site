// Активные входы: устройство и место. Настоящие обработчики и миграции, база — SQLite в памяти.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createSession } from "../functions/_lib/core.js";
import { deviceOf, placeOf } from "../functions/_lib/device.js";
import { startChallenge } from "../functions/_lib/tglogin.js";
import { onRequestGet } from "../functions/api/account.js";

const DIR = new URL("../migrations/", import.meta.url);
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const APP = "CyberZen/0.4 (Android 14; Samsung SM-A515F)";

function base(skip = "") {
  const raw = new DatabaseSync(":memory:");
  for (const f of readdirSync(DIR).filter((n) => n.endsWith(".sql") && n !== skip).sort()) raw.exec(readFileSync(new URL(f, DIR), "utf8"));
  raw.exec("INSERT INTO users (id, email, pw_hash, pw_salt, pw_iter, email_verified, created_at) VALUES (1, 'a@b.uz', 'x', 'x', 1, 1, 1), (2, 'c@d.uz', 'x', 'x', 1, 1, 1)");
  const prepare = (sql, args = []) => {
    const params = () => { const used = [...new Set([...sql.matchAll(/\?(\d+)/g)].map((m) => Number(m[1])))]; return used.length ? [Object.fromEntries(used.map((n) => [`$p${n}`, args[n - 1]]))] : []; };
    const stmt = () => raw.prepare(sql.replace(/\?(\d+)/g, "$$p$1"));
    return { bind: (...a) => prepare(sql, a), first: async () => stmt().get(...params()) ?? null, all: async () => ({ results: stmt().all(...params()) }), run: async () => ({ meta: { changes: Number(stmt().run(...params()).changes) } }) };
  };
  return { DB: { prepare }, raw };
}
const from = (ua, cf, cookie) => {
  const r = new Request("https://cyberzen.uz/api/account", { headers: { ...(ua ? { "User-Agent": ua } : {}), ...(cookie ? { Cookie: cookie } : {}), "CF-Connecting-IP": "203.0.113.7" } });
  if (cf) Object.defineProperty(r, "cf", { value: cf });
  return r;
};
const list = async (env, cookie) => (await (await onRequestGet({ request: from(CHROME, null, cookie.split(";")[0]), env })).json()).sessions;

test("устройство: приложение, браузеры и мусор", () => {
  const d = (ua) => deviceOf(from(ua));
  assert.equal(d(APP), "Samsung SM-A515F, Android 14");
  assert.equal(d(CHROME), "Chrome, Windows");
  assert.equal(d(`${CHROME} Edg/140.0`), "Edge, Windows");
  assert.equal(d("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"), "Safari, iOS");
  assert.equal(d(null), null);
  assert.equal(d("CyberZen/0.4 (Android 14; <img src=x onerror=1>)"), "Android"); // разметка в имя не попадает
  assert.equal(d(`CyberZen/0.4 (Android 14; ${"A".repeat(300)})`), "Android");
});

test("место: страна и город от Cloudflare, неизвестное остаётся пустым", () => {
  assert.deepEqual(placeOf(from(APP, { country: "UZ", city: "Tashkent" })), { country: "UZ", city: "Tashkent" });
  assert.deepEqual(placeOf(from(APP, { country: "UZ" })), { country: "UZ", city: null });
  for (const cf of [null, {}, { country: "XX", city: "?" }, { country: "T1", city: "x" }]) assert.deepEqual(placeOf(from(APP, cf)), { country: null, city: null });
});

test("список входов: своё устройство и место видны, чужие входы и IP нет", async () => {
  const env = base();
  await createSession(env, from(CHROME, { country: "DE", city: "Berlin" }), 1);
  await createSession(env, from("Firefox/1", { country: "US", city: "Secret" }), 2);
  const mine = await createSession(env, from(APP, { country: "UZ", city: "Tashkent" }), 1);
  const sessions = await list(env, mine.cookie);
  assert.equal(sessions.length, 2);
  const now = sessions.find((s) => s.current), other = sessions.find((s) => !s.current);
  assert.deepEqual([now.device, now.country, now.city], ["Samsung SM-A515F, Android 14", "UZ", "Tashkent"]);
  assert.deepEqual([other.device, other.country, other.city], ["Chrome, Windows", "DE", "Berlin"]);
  assert.deepEqual(Object.keys(now).sort(), ["city", "country", "current", "device", "expires", "started"]);
  assert.doesNotMatch(JSON.stringify([sessions, env.raw.prepare("SELECT * FROM sessions").all()]), /203\.0\.113\.7/);
});

test("до миграции 0023 вход и список работают, поля пустые", async () => {
  const env = base("0023_session_device.sql");
  const s = await createSession(env, from(APP, { country: "UZ", city: "Tashkent" }), 1);
  const [one] = await list(env, s.cookie);
  assert.deepEqual([one.current, one.device, one.country, one.city], [true, null, null, null]);
});

test("новая строка правил есть на обеих страницах и переведена", () => {
  const text = "Для каждого действующего входа сайт хранит короткое название устройства";
  for (const f of ["dist/privacy.html", "dist/terms.html", "assets/js/i18n-dict.js", "dist/assets/js/i18n-dict.js"]) assert.equal(readFileSync(f, "utf8").split(text).length, 2, f);
  const line = readFileSync("assets/js/i18n-dict.js", "utf8").split(/\r?\n/).find((l) => l.includes(text));
  assert.equal(JSON.parse(line.replace(/,$/, "")).length, 3);
});

test("страница аккаунта: место для подсказки есть в разметке, подсказка переведена", () => {
  const hint = /id="acc-sess-place" hidden>([^<]+)</.exec(readFileSync("dist/account.html", "utf8"))[1];
  assert.ok(readFileSync("dist/assets/js/i18n-dict.js", "utf8").includes(`["${hint}",`));
  assert.ok(readFileSync("dist/assets/js/auth.js", "utf8").includes('$("acc-sess-place")'));
});

test("бот называет телефон с приложением, браузер как раньше, подделку не пропускает", async () => {
  const env = base();
  Object.assign(env, { TELEGRAM_BOT_TOKEN: "t", OWNER_CHAT_ID: "1", TELEGRAM_WEBHOOK_SECRET: "s" });
  env.DB.batch = async (list) => { const out = []; for (const q of list) out.push(await q.run()); return out; };
  const real = globalThis.fetch, sent = [];
  globalThis.fetch = async (_, init) => { sent.push(JSON.parse(init.body)); return Response.json({ ok: true, result: { message_id: 5 } }); };
  const ask = async (ua, n) => {
    const r = await startChallenge(env, from(ua), { tokenHash: `h${n}`, user: { id: 1, email: "a@b.uz" } });
    assert.equal(r.status, "ok");
    const m = sent.at(-1);
    assert.ok(m.reply_markup.inline_keyboard.flat().some((b) => b.text === String(r.code)));
    return m.text.split("\n").find((l) => l.startsWith("💻"));
  };
  try {
    assert.equal(await ask("CyberZen/0.6 (Android 14; Samsung SM-A515F)", 1), "💻 приложение CyberZen: Samsung SM-A515F, Android 14");
    assert.equal(await ask(CHROME, 2), "💻 Chrome на Windows");
    assert.equal(await ask("CyberZen/0.6 (Android 14; <b>x</b>)", 3), "💻 браузер на Android");
  } finally { globalThis.fetch = real; }
});
