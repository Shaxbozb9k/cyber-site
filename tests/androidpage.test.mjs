import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { onRequest } from "../functions/android.js";
import { appStrip } from "../functions/_lib/androidpage.js";

const live = JSON.parse(readFileSync("dist/android/version.json", "utf8"));
const env = (v) => ({ ASSETS: { fetch: async () => (v === null ? new Response("x", { status: 404 }) : Response.json(v)) } });
const open = (lang, v = live, method = "GET") => onRequest({ request: new Request("https://cyberzen.uz/android", { method, headers: { Cookie: `cz_lang=${lang}` } }), env: env(v) });

test("страница приложения: ссылка, версия, размер и отпечаток выложенного файла на трёх языках", async () => {
  for (const [lang, word] of [["ru", "Скачать APK"], ["uz", "APK yuklab oliş"], ["en", "Download APK"]]) {
    const r = await open(lang), text = await r.text();
    assert.equal(r.status, 200);
    assert.ok(text.includes(`href="${live.file}" download`) && text.includes(word) && text.includes(live.versionName) && text.includes(live.sha256), lang);
    assert.ok(text.includes((live.size / 1e6).toFixed(1)));
    for (const [, img] of text.matchAll(/src="(\/assets\/img\/app\/[^"]+)"/g)) assert.ok(existsSync(`dist${img}`), img);
    assert.doesNotMatch(text.slice(text.indexOf("<main")), /undefined|\{[vs]\}|style="/);
  }
  assert.ok(existsSync(`dist${live.file}`));
});

test("страница приложения: без файла или с чужим адресом кнопки нет", async () => {
  for (const v of [null, {}, { ...live, file: "https://evil.example/a.apk" }, { ...live, file: "/android/../a.apk" }, { ...live, sha256: "<b>" }, { ...live, versionName: "<i>" }]) {
    const text = await (await open("ru", v)).text();
    assert.ok(text.includes("временно недоступен"));
    assert.doesNotMatch(text, /\.apk"|evil|<i>1/);
  }
});

test("страница приложения: на неё ведут главная, подвал и карта сайта", async () => {
  assert.match(appStrip("uz"), /href="\/android"/);
  assert.match(readFileSync("dist/terms.html", "utf8"), /href="\/android">Приложение</);
  assert.match(readFileSync("functions/sitemap.xml.js", "utf8"), /"\/android"/);
  assert.equal((await open("ru", live, "POST")).status, 405);
});
