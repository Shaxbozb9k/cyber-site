import { test } from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "../functions/api/public/threats.js";

const call = async (env, answer) => {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const body = answer(String(url));
    return body ? new Response(JSON.stringify(body)) : new Response("", { status: 500 });
  };
  try {
    const r = await onRequestGet({ request: new Request("https://x/api/public/threats"), env, waitUntil() {} });
    return { status: r.status, body: await r.json() };
  } finally { globalThis.fetch = real; }
};
const victims = (url) => (url.includes("ransomware.live") ? [
  { country: "US", discovered: "2026-12-17T10:00:00", group: "a", victim: "Secret Corp" },
  { country: "de", discovered: "2026-12-18T10:00:00", group: "b", victim: "Hidden GmbH" },
  { country: "US", discovered: "2026-12-16T10:00:00", group: "c" },
  { country: "", discovered: "2026-12-18T11:00:00", group: "d" },
] : null);

test("глобус: без токена страны считаются по ransomware.live, названия пострадавших не уходят", async () => {
  const { status, body } = await call({}, victims);
  assert.equal(status, 200);
  assert.deepEqual(body.items, [{ from: "US", value: 2 }, { from: "DE", value: 1 }]);
  assert.equal(body.total, 3);
  assert.deepEqual(body.latest[0], { code: "DE", group: "b", at: "2026-12-18T10:00:00" });
  assert.doesNotMatch(JSON.stringify(body), /Secret|Hidden/);
});

test("глобус: с токеном приходят пары из Cloudflare Radar", async () => {
  const top_0 = [{ originCountryAlpha2: "US", targetCountryAlpha2: "DE", value: "4.5" }];
  const { body } = await call({ CF_RADAR_TOKEN: "t" }, (url) => (url.includes("/radar/") ? { success: true, result: { top_0 } } : null));
  assert.deepEqual(body.items, [{ from: "US", to: "DE", value: 4.5 }]);
});

test("глобус: отказ Radar переключает на ransomware.live, отказ обоих даёт 502", async () => {
  assert.equal((await call({ CF_RADAR_TOKEN: "t" }, victims)).body.source, "ransomware.live");
  assert.equal((await call({}, () => null)).status, 502);
});
