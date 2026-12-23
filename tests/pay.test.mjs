import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { mapPage, subPage, access } from "../functions/_lib/academy.js";
import { addPayment, invoicePayload, paidUntil, parsePayload } from "../functions/_lib/pay.js";
import { amountText, currencyOf, grant, onCardButton, pending, subs } from "../functions/_lib/card.js";
import { onRequestPost as bot } from "../functions/api/paybot.js";
import { onRequestPost as cardApi } from "../functions/api/card.js";
import { onRequestGet as subApi } from "../functions/api/subscription.js";

// настоящий SQLite с нашей миграцией, обёрнутый под интерфейс D1
function d1() {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY); CREATE TABLE rate_limits (key TEXT PRIMARY KEY, count INTEGER, reset_at INTEGER); CREATE TABLE lessons (slug TEXT, lang TEXT, published INTEGER); INSERT INTO users VALUES (7);");
  db.exec(readFileSync("migrations/0014_payments.sql", "utf8"));
  return { raw: db, prepare(sql) {
    let args = [];
    // D1 нумерует параметры ?1, ?2: передаём их как именованные
    const named = () => (args.length ? [Object.fromEntries(args.map((v, i) => [`?${i + 1}`, v]))] : []);
    const q = { bind: (...a) => ((args = a), q), run: async () => { const r = db.prepare(sql).run(...named()); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
      first: async () => db.prepare(sql).get(...named()) ?? null, all: async () => ({ results: db.prepare(sql).all(...named()) }) };
    return q;
  } };
}
const now = () => Math.floor(Date.now() / 1000);

test("подписка: сроки складываются, повтор платежа не продлевает", async () => {
  const env = { PAID_ON: "1", DB: d1() };
  const at = now();
  assert.equal(await paidUntil(env, 7), 0);
  assert.equal(await addPayment(env, { charge: "a", uid: 7, plan: "m1", stars: 500, tgUser: 1, at }), true);
  assert.equal(await addPayment(env, { charge: "a", uid: 7, plan: "m1", stars: 500, tgUser: 1, at }), false);
  assert.equal(await paidUntil(env, 7), at + 30 * 86400);
  await addPayment(env, { charge: "b", uid: 7, plan: "m3", stars: 1400, tgUser: 1, at });
  assert.equal(await paidUntil(env, 7), at + 120 * 86400);
  assert.deepEqual(parsePayload(invoicePayload(7, "y1")), { uid: 7, plan: "y1" });
  for (const bad of ["sub:0:m1", "sub:7:free", "sub:7:m1:x", ""]) assert.equal(parsePayload(bad), null);
});

test("бот оплаты: чужой секрет отклоняется, неверная сумма не проходит, оплата открывает доступ", async () => {
  const DB = d1(), sent = [];
  const env = { PAID_ON: "1", DB, PAY_BOT_TOKEN: "t", PAY_WEBHOOK_SECRET: "s" };
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => (sent.push([String(url).split("/").pop(), JSON.parse(init.body)]), new Response('{"ok":true}'));
  try {
    const hook = (body, secret = "s") => bot({ env, request: new Request("https://cyberzen.uz/api/paybot", { method: "POST", headers: { "X-Telegram-Bot-Api-Secret-Token": secret }, body: JSON.stringify(body) }) });
    const check = (amount, payload = "sub:7:m1") => hook({ pre_checkout_query: { id: "q", currency: "XTR", total_amount: amount, invoice_payload: payload, from: { id: 1 } } });
    assert.equal((await hook({}, "wrong")).status, 401);
    await check(1); assert.equal(sent.at(-1)[1].ok, false);
    await check(500, "sub:99:m1"); assert.equal(sent.at(-1)[1].ok, false);
    await check(500); assert.equal(sent.at(-1)[1].ok, true);
    await hook({ message: { chat: { id: 1, type: "private" }, from: { id: 1 }, successful_payment: { currency: "XTR", total_amount: 500, invoice_payload: "sub:7:m1", telegram_payment_charge_id: "c1" } } });
    assert.ok((await paidUntil(env, 7)) > now());
  } finally { globalThis.fetch = real; }
});

test("замок: без бота Blue бесплатный, с ботом платный кроме фундамента; Red платный всегда", async () => {
  const req = new Request("https://cyberzen.uz/academy", { headers: { Cookie: "cz_lang=ru" } });
  const off = await access({ PAID_ON: "1", DB: d1(), ACADEMY_OPEN: "1" }, req);
  assert.deepEqual(["b1-intro", "b2-1", "r0-1"].map(off.locked), [false, false, true]);
  const env = { PAID_ON: "1", DB: d1(), ACADEMY_OPEN: "1", PAY_BOT_TOKEN: "t", PAY_WEBHOOK_SECRET: "s" };
  const on = await access(env, req);
  assert.deepEqual(["b1-intro", "b2-1", "b5-1", "r0-1"].map(on.locked), [false, true, true, true]);
  const map = await (await mapPage(env, req)).text();
  const blue = map.slice(map.indexOf('id="blue"'), map.indexOf('id="red"'));
  assert.match(blue, /ac-level[\s\S]*ac-lock[\s\S]*href="\/obuna"/);
  const page = await (await subPage(env, new Request("https://cyberzen.uz/obuna", { headers: { Cookie: "cz_lang=ru" } }))).text();
  for (const x of ["500", "1400", "2700", "5000", "Оплата не возвращается"]) assert.ok(page.includes(x), x);
});

test("бот оплаты: меню кнопками под картинкой, язык запоминается", async () => {
  const DB = d1(), sent = [];
  DB.raw.exec(readFileSync("migrations/0015_paybot_lang.sql", "utf8"));
  const env = { PAID_ON: "1", DB, PAY_BOT_TOKEN: "t", PAY_WEBHOOK_SECRET: "s" };
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => (sent.push([String(url).split("/").pop(), JSON.parse(init.body)]), new Response('{"ok":true,"result":{"message_id":9}}'));
  const last = () => sent.at(-1)[1];
  const keys = () => last().reply_markup.inline_keyboard.flat();
  try {
    const hook = (body) => bot({ env, request: new Request("https://cyberzen.uz/api/paybot", { method: "POST", headers: { "X-Telegram-Bot-Api-Secret-Token": "s" }, body: JSON.stringify(body) }) });
    const from = { id: 5, language_code: "en" }, chat = { id: 5, type: "private" };
    const say = (text, extra = {}) => hook({ message: { chat, from, text, ...extra } });
    const tap = (data) => hook({ callback_query: { id: "c", from, data, message: { chat, message_id: 3, photo: [{}] } } });
    await say("/start");
    assert.deepEqual(sent.find(([m]) => m === "setWebhook")[1].allowed_updates, ["message", "pre_checkout_query", "callback_query"]);
    assert.match(last().photo, /paybot\.png/);
    assert.deepEqual(keys().map((b) => b.callback_data), ["lang:ru", "lang:uz", "lang:en"]);
    await tap("lang:uz");
    assert.equal(sent.at(-1)[0], "editMessageCaption");
    assert.equal(keys()[0].text, "💳 Tariflar");
    await tap("plans");
    assert.deepEqual(keys().slice(0, 4).map((x) => x.callback_data), ["buy:m1", "buy:m3", "buy:m6", "buy:y1"]);
    await tap("buy:m3");
    const prompt = last().text;
    assert.equal(last().reply_markup.force_reply, true);
    DB.raw.exec("ALTER TABLE users ADD COLUMN username TEXT; UPDATE users SET username = 'volodya' WHERE id = 7");
    await say("nobody", { reply_to_message: { text: prompt } });
    assert.ok(!sent.some(([m]) => m === "sendInvoice"));
    await say("@Volodya", { reply_to_message: { text: prompt } });
    assert.equal(sent.at(-1)[0], "sendInvoice");
    assert.deepEqual([last().payload, last().prices[0].amount, last().currency], ["sub:7:m3", 1400, "XTR"]);
    await tap("terms");
    assert.match(last().caption, /qaytarilmaydi/);
    await tap("support");
    assert.equal(last().reply_markup.force_reply, true);
    await say("pul tölandi", { reply_to_message: { text: last().text } });
    assert.match(last().text, /Yetkazdim/);
  } finally { globalThis.fetch = real; }
});

test("перевод на карту: заявка не открывает доступ, открывает только кнопка владельца", async () => {
  const DB = d1(), sent = [];
  DB.raw.exec("ALTER TABLE users ADD COLUMN email TEXT;");
  DB.raw.exec(readFileSync("migrations/0016_card_requests.sql", "utf8"));
  const env = { PAID_ON: "1", DB, TELEGRAM_BOT_TOKEN: "t", OWNER_CHAT_ID: "1", CARD_HUMO: "9860 0000 0000 0000" };
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => (String(url).includes("cbu.uz") ? new Response('[{"Ccy":"USD","Rate":"12118.67","Nominal":"1","Date":"19.12.2026"},{"Ccy":"RUB","Rate":"145.74","Nominal":"1","Date":"19.12.2026"}]')
    : (sent.push(JSON.parse(init.body)), new Response('{"ok":true}')));
  try {
    const r = { usd: 12118.67, rub: 145.74 };
    assert.equal(amountText("humo", "m1", "uzs", r), "85 000 UZS");
    assert.equal(amountText("visa", "y1", "usd", r), "$65");
    assert.equal(amountText("humo", "m1", "rub", r), "590 ₽ = 85 000 UZS");
    assert.equal(amountText("visa", "m3", "uzs", r), "219 000 UZS = $18");
    DB.raw.prepare("INSERT INTO card_requests (user_id, plan, method, amount, last4, paid_note, status, created_at) VALUES (7,'m3','humo','x','1111','now','new',1)").run();
    assert.equal(await paidUntil(env, 7), 0);
    const tap = (data) => onCardButton({ env }, { id: "c", data, message: { chat: { id: 1 }, message_id: 2, text: "заявка" } });
    assert.equal(await tap("other:1"), false);
    assert.equal(await tap("card:ok:1"), true);
    const until = await paidUntil(env, 7);
    assert.ok(until > now() + 89 * 86400);
    await tap("card:ok:1");
    await tap("card:no:1");
    assert.equal(await paidUntil(env, 7), until);
    assert.equal(DB.raw.prepare("SELECT status FROM card_requests").get().status, "ok");
    // гость не видит номер карты
    const page = await (await subPage(env, new Request("https://cyberzen.uz/obuna"))).text();
    assert.doesNotMatch(page, /9860/);
  } finally { globalThis.fetch = real; }
});

test("валюта: по языку сайта, а выбранная на странице важнее", () => {
  const at = (cookie) => new Request("https://cyberzen.uz/obuna", { headers: { Cookie: cookie } });
  assert.equal(currencyOf(at(""), "ru"), "rub");
  assert.equal(currencyOf(at("cz_cur=uzs"), "ru"), "uzs");
  assert.equal(currencyOf(at("cz_cur=btc"), "en"), "usd");
});

test("владелец: отклонённое можно открыть, подписку можно выдать по никнейму", async () => {
  const DB = d1();
  DB.raw.exec("ALTER TABLE users ADD COLUMN username TEXT; UPDATE users SET username = 'volodya' WHERE id = 7");
  DB.raw.exec(readFileSync("migrations/0016_card_requests.sql", "utf8"));
  DB.raw.prepare("INSERT INTO card_requests (user_id, plan, method, amount, last4, paid_note, status, created_at) VALUES (7,'m1','humo','x','1111','now','new',1)").run();
  const env = { DB };
  const tap = (data) => onCardButton({ env }, { id: "c", data, message: { chat: { id: 1 }, message_id: 2, text: "заявка" } });
  DB.raw.exec("ALTER TABLE users ADD COLUMN email TEXT");
  const said = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => (said.push(JSON.parse(init.body)), new Response('{"ok":true}'));
  Object.assign(env, { TELEGRAM_BOT_TOKEN: "t", OWNER_CHAT_ID: "1" });
  try { await pending(env); } finally { globalThis.fetch = real; }
  assert.equal(said[0].reply_markup.inline_keyboard[0][0].callback_data, "card:ok:1");
  delete env.TELEGRAM_BOT_TOKEN;
  assert.equal(await subs(env), "Активных подписок нет.");
  await tap("card:no:1");
  assert.equal(await paidUntil(env, 7), 0);
  await tap("card:ok:1");
  const first = await paidUntil(env, 7);
  assert.ok(first > now());
  assert.match(await grant(env, ["Volodya", "3"], 50), /выдана/);
  await grant(env, ["volodya", "3"], 50);
  assert.equal(await paidUntil(env, 7), first + 90 * 86400);
  assert.match(await subs(env), /Активные подписки: 1[\s\S]*volodya — до \d{4}-\d\d-\d\d \(выдана вручную\)/);
  assert.match(await grant(env, ["nobody", "1"], 51), /нет/);
  assert.match(await grant(env, ["volodya", "2"], 52), /Пиши так/);
});

test("квитанция: принимается только JPEG, уходит владельцу фотографией", async () => {
  const DB = d1(), sent = [];
  DB.raw.exec("ALTER TABLE users ADD COLUMN email TEXT; ALTER TABLE users ADD COLUMN username TEXT; CREATE TABLE sessions (x);");
  DB.raw.exec(readFileSync("migrations/0016_card_requests.sql", "utf8"));
  const prepare = DB.prepare.bind(DB);
  DB.prepare = (sql) => (sql.includes("sessions")
    ? { bind() { return this; }, first: async () => ({ id: 7, email: "a@example.test", mfa_ok: 0, created_at: 9999999999, expires_at: 9999999999 }), run: async () => ({ meta: {} }) }
    : prepare(sql));
  const env = { PAID_ON: "1", DB, TELEGRAM_BOT_TOKEN: "t", OWNER_CHAT_ID: "1", CARD_HUMO: "0000 0000 0000 0000", ACADEMY_OPEN: "1" };
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("cbu.uz")) return new Response("[]");
    sent.push([String(url).split("/").pop(), init.body]);
    return new Response('{"ok":true,"result":{"photo":[{"file_id":"small"},{"file_id":"big"}]}}');
  };
  try {
    const post = (receipt) => cardApi({ env, request: new Request("https://cyberzen.uz/api/card", { method: "POST",
      headers: { Origin: "https://cyberzen.uz", "Content-Type": "application/json", Cookie: "__Secure-sid=abc" }, body: JSON.stringify({ plan: "m1", method: "humo", receipt }) }) });
    assert.equal((await post("data:image/png;base64,AAAA")).status, 400);
    assert.equal((await post("data:image/jpeg;base64," + Buffer.alloc(200).toString("base64"))).status, 400);
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200)]).toString("base64");
    assert.equal((await post("data:image/jpeg;base64," + jpeg)).status, 200);
    assert.equal(sent.at(-1)[0], "sendPhoto");
    assert.ok(sent.at(-1)[1] instanceof FormData);
    assert.equal(DB.raw.prepare("SELECT paid_note FROM card_requests").get().paid_note, "big");
    assert.equal(await paidUntil(env, 7), 0);
  } finally { globalThis.fetch = real; }
});

test("аккаунт: тариф и уведомления берутся из регистрации, оплат и заявок", async () => {
  const DB = d1();
  DB.raw.exec("ALTER TABLE users ADD COLUMN created_at INTEGER; UPDATE users SET created_at = 100 WHERE id = 7");
  DB.raw.exec(readFileSync("migrations/0016_card_requests.sql", "utf8"));
  DB.raw.prepare("INSERT INTO card_requests (user_id, plan, method, amount, last4, paid_note, status, created_at, decided_at) VALUES (7,'m1','humo','x','','f','no',200,300)").run();
  await addPayment({ DB }, { charge: "gift:1", uid: 7, plan: "m3", stars: 0, tgUser: 0, at: now() });
  const prepare = DB.prepare.bind(DB);
  DB.prepare = (sql) => (sql.includes("sessions")
    ? { bind() { return this; }, first: async () => ({ id: 7, email: "a@example.test", mfa_ok: 0, created_at: 9999999999 }), run: async () => ({ meta: {} }) }
    : prepare(sql));
  const get = (cookie) => subApi({ env: { DB }, request: new Request("https://cyberzen.uz/api/subscription", { headers: { Cookie: cookie } }) });
  assert.equal((await get("")).status, 403);
  const d = await (await get("__Secure-sid=abc")).json();
  assert.ok(d.until > now());
  assert.deepEqual(d.events.map((e) => [e.kind, e.how]), [["paid", "gift"], ["declined", undefined], ["signup", undefined]]);
});

test("временно бесплатно: всё открыто вошедшим, тарифы не продаются", async () => {
  const env = { DB: d1(), ACADEMY_OPEN: "1", PAY_BOT_TOKEN: "t", PAY_WEBHOOK_SECRET: "s" };
  const a = await access(env, new Request("https://cyberzen.uz/academy"));
  assert.deepEqual(["b2-1", "b5-1", "r0-1", "r2-2"].map(a.locked), [false, false, false, false]);
  assert.equal(a.paid, false, "без входа экзамен не открывается");
  const page = await (await subPage(env, new Request("https://cyberzen.uz/obuna", { headers: { Cookie: "cz_lang=ru" } }))).text();
  assert.match(page, /Сейчас всё бесплатно/);
  assert.doesNotMatch(page, /data-plan=|1400/);
});
