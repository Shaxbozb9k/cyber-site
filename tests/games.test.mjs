// Мини-игры на game.cyberzen.uz: маршруты поддомена и запреты CSP.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { onRequest as middleware } from "../functions/_middleware.js";

const file = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const run = async (url, init) => {
  const seen = [];
  const env = { ASSETS: { fetch: async (u) => { seen.push("asset " + new URL(u).pathname); return new Response("<h1>Hiyla bozori</h1>"); } } };
  const res = await middleware({ request: new Request(url, init), env, waitUntil() {},
    next: async () => { seen.push("next"); return new Response("ok", { headers: { "Content-Type": "text/plain" } }); } });
  return { res, seen, to: res.headers.get("Location") };
};

test("игры: «/» поддомена отдаёт страницу игр с заголовками защиты", async () => {
  const { res, seen } = await run("https://game.cyberzen.uz/");
  assert.equal(res.status, 200);
  assert.deepEqual(seen, ["asset /game"]);
  assert.match(await res.text(), /Hiyla bozori/);
  assert.match(res.headers.get("Content-Security-Policy"), /script-src 'self'/);
  assert.match(res.headers.get("Content-Type"), /text\/html/);
  assert.equal(await (await run("https://game.cyberzen.uz/", { method: "HEAD" })).res.text(), "");
});

test("игры: файлы открываются, остальные адреса ведут на основной сайт, служебные закрыты", async () => {
  for (const p of ["/assets/js/games.js", "/favicon.ico", "/robots.txt"]) assert.deepEqual((await run(`https://game.cyberzen.uz${p}`)).seen, ["next"]);
  assert.equal((await run("https://game.cyberzen.uz/login?a=1")).to, "https://cyberzen.uz/login?a=1");
  assert.equal((await run("https://game.cyberzen.uz/admin")).to, "https://cyberzen.uz/admin");
  assert.equal((await run("https://game.cyberzen.uz/game")).to, "/");
  assert.equal((await run("https://game.cyberzen.uz/api/login", { method: "POST", body: "{}" })).res.status, 404);
});

test("игры: /game основного сайта ведёт на поддомен, остальной сайт и академия не задеты", async () => {
  assert.equal((await run("https://cyberzen.uz/game")).to, "https://game.cyberzen.uz/");
  for (const u of ["https://cyberzen.uz/", "https://cyberzen.uz/login", "https://academy.cyberzen.uz/login", "https://x.pages.dev/game"]) {
    const r = await run(u);
    assert.equal(r.to, null, u);
    assert.deepEqual(r.seen, ["next"], u);
  }
});

test("игры: в собранной странице нет встроенных стилей и скриптов, которые запретит CSP", () => {
  const html = file("dist/game.html"), js = file("dist/assets/js/games.js");
  assert.ok(!/<style|\sstyle=|\son\w+=/.test(html + js));
  assert.ok(!/<script(?![^>]*\ssrc=)/.test(html));
  assert.match(html, /games\.css\?v=\w+/);
  assert.match(html, /games\.js\?v=\w+/);
});
