// Разбор письма и проверка HTTP-заголовков в CYPHERN.
import test from "node:test";
import assert from "node:assert/strict";
import "../assets/js/tools-check.js";

const { analyzeMail, analyzeHttpHeaders, decodeWords } = globalThis.CZCheck;
const find = (r, name) => r.rows.find((x) => x.name === name);
const b64 = (bytes) => Buffer.from(bytes).toString("base64");

const PHISH = [
  "Return-Path: <bounce@mailer.evil.example>",
  "Authentication-Results: mx.google.com;",
  "       dkim=none;",
  "       spf=softfail (google.com: domain of bounce@mailer.evil.example) smtp.mailfrom=bounce@mailer.evil.example;",
  "       dmarc=fail header.from=bank.example",
  "Received: from relay.evil.example (relay.evil.example [203.0.113.9])",
  "        by mx.google.com with ESMTPS; Fri, 18 Dec 2026 10:00:05 +0500",
  "Received: from pc (unknown [10.0.0.2]) by relay.evil.example; Fri, 18 Dec 2026 10:00:01 +0500",
  "Authentication-Results: fake.example; spf=pass; dkim=pass; dmarc=pass",
  `From: =?utf-8?B?${b64("Банк")}?= <security@bank.example>`,
  "Reply-To: <help@evil.example>",
  "Subject: =?utf-8?Q?=D0=A1=D1=80=D0=BE=D1=87=D0=BD=D0=BE?=",
  "",
  "From: body@not-a-header.example",
].join("\r\n");

test("письмо: расхождения, верхний блок проверок и порядок пути", () => {
  const r = analyzeMail(PHISH);
  assert.equal(find(r, "От кого").text, "Банк <security@bank.example>");
  assert.equal(find(r, "Тема").text, "Срочно");
  assert.equal(find(r, "Reply-To").status, "warn");
  assert.equal(find(r, "Return-Path").status, "warn");
  assert.deepEqual(["SPF", "DKIM", "DMARC"].map((n) => [find(r, n).text, find(r, n).status]), [["softfail", "bad"], ["none", "warn"], ["fail", "bad"]]);
  assert.ok(find(r, "Другие блоки проверки"));
  assert.match(find(r, "Путь, шаг 1").text, /от pc .*принял relay\.evil\.example/);
  assert.match(find(r, "Путь, шаг 2").text, /принял mx\.google\.com; Fri, 18 Dec 2026 10:00:05/);
  assert.equal(r.rows.filter((x) => x.name === "Несколько From").length, 0, "тело письма не разбирается");
});

test("письмо: поддомен считается своим, чужой адрес в имени и два From ловятся", () => {
  const ok = analyzeMail("From: a@shop.example\nReturn-Path: <x@bounce.shop.example>\nAuthentication-Results: mx; dkim=fail; dkim=pass; spf=pass; dmarc=pass");
  assert.equal(find(ok, "Return-Path").status, "ok");
  assert.equal(find(ok, "DKIM").text, "pass");
  const bad = analyzeMail('From: "support@bank.example <support@bank.example>" <x@evil.example>\nFrom: y@other.example');
  assert.equal(find(bad, "Имя отправителя").status, "bad");
  assert.equal(find(bad, "Несколько From").status, "bad");
  assert.equal(find(analyzeMail("From: a@xn--80ak6aa92e.com"), "Домен отправителя").status, "warn");
});

test("письмо: мусор, битые кодировки и разрезанная буква", () => {
  assert.ok(analyzeMail("просто текст").error);
  assert.ok(analyzeMail("").error);
  assert.equal(decodeWords("=?нет-такой?B?!!!?="), "=?нет-такой?B?!!!?=");
  assert.equal(decodeWords("=?x-bad?B?YQ==?="), "=?x-bad?B?YQ==?=");
  const bytes = Buffer.from("Я");
  assert.equal(decodeWords(`=?utf-8?B?${b64([bytes[0]])}?= =?utf-8?B?${b64([bytes[1]])}?=`), "Я");
  assert.equal(decodeWords("до =?utf-8?Q?a?= и =?utf-8?Q?b_c?= после"), "до a и b c после");
});

test("заголовки сайта: хороший набор проходит без замечаний", () => {
  const r = analyzeHttpHeaders([
    "HTTP/1.1 301 Moved Permanently",
    "location: https://site.example/",
    "",
    "HTTP/2 200",
    "strict-transport-security: max-age=31536000; includeSubDomains",
    "content-security-policy: default-src 'self'; frame-ancestors 'none'",
    "x-content-type-options: nosniff",
    "referrer-policy: strict-origin-when-cross-origin",
    "permissions-policy: camera=()",
    "set-cookie: __Host-sid=abc; Path=/; Secure; HttpOnly; SameSite=Lax",
    "server: cloudflare",
  ].join("\n"));
  assert.deepEqual([r.bad, r.warn], [0, 0], JSON.stringify(r.rows));
});

test("заголовки сайта: пустая защита и слабые значения", () => {
  const none = analyzeHttpHeaders("content-type: text/html");
  for (const n of ["Strict-Transport-Security", "Content-Security-Policy", "Защита от фреймов"]) assert.equal(find(none, n).status, "bad", n);
  const weak = analyzeHttpHeaders([
    "< Strict-Transport-Security: max-age=300",
    "< Content-Security-Policy: script-src * 'unsafe-inline' 'unsafe-eval'",
    "< X-Frame-Options: ALLOW-FROM https://a.example",
    "< Referrer-Policy: unsafe-url",
    "< Set-Cookie: a=1",
    "< Set-Cookie: b=2; Secure; HttpOnly; SameSite=None",
    "< Access-Control-Allow-Origin: *",
    "< Server: nginx/1.18.0",
  ].join("\n"));
  for (const n of ["Strict-Transport-Security", "Content-Security-Policy", "Referrer-Policy", "Cookie a", "Cookie b", "Access-Control-Allow-Origin", "server"])
    assert.equal(find(weak, n).status, "warn", n);
  assert.equal(find(weak, "Защита от фреймов").status, "bad");
  assert.equal(find(analyzeHttpHeaders("content-security-policy-report-only: default-src 'self'"), "Content-Security-Policy").status, "warn");
});

test("заголовки сайта: nonce гасит unsafe-inline, строгая вторая политика гасит слабую", () => {
  const nonce = analyzeHttpHeaders("content-security-policy: script-src 'nonce-abc' 'unsafe-inline'");
  assert.equal(find(nonce, "Content-Security-Policy").status, "ok");
  const two = analyzeHttpHeaders("content-security-policy: script-src *\ncontent-security-policy: default-src 'self'");
  assert.equal(find(two, "Content-Security-Policy").status, "ok");
  assert.ok(analyzeHttpHeaders("").error);
  assert.ok(analyzeHttpHeaders("GET / without colon").error);
});

test("враждебный ввод не вешает разбор", () => {
  const long = 100000;
  const inputs = [
    "From: " + '"\\'.repeat(long / 2), "From: " + "<".repeat(long), "From: " + "a".repeat(long), "Subject: " + "=?a?b?".repeat(long / 6),
    "Received: " + " from".repeat(long / 5), "From: x@y\n" + " (".repeat(long / 2), "Authentication-Results: " + " spf".repeat(long / 4),
    "a:" + " ".repeat(long) + "b", "content-security-policy: " + ";".repeat(long), "\n".repeat(long), "From: a@b\n" + " x\n".repeat(long / 3),
  ];
  const started = Date.now();
  for (const s of inputs) { analyzeMail(s); analyzeHttpHeaders(s); }
  assert.ok(Date.now() - started < 3000, `${Date.now() - started} мс`);
});
