import { test } from "node:test";
import assert from "node:assert/strict";
import { onRequestGet, parseV4, isSpecial } from "../functions/api/public/ip.js";

const ZONES = {
  "A example.test": ["93.184.216.34"],
  "PTR 8.8.8.8.in-addr.arpa": ["dns.google."],
  "TXT 8.8.8.8.origin.asn.cymru.com": ['"15169 | 8.8.8.0/24 | US | arin | 2023-12-28"'],
  "TXT AS15169.asn.cymru.com": ['"15169 | US | arin | 2000-03-30 | GOOGLE, US"'],
};
const asked = [];
function fakeDns(broken = false) {
  globalThis.fetch = async (url) => {
    const u = new URL(url), key = `${u.searchParams.get("type")} ${u.searchParams.get("name")}`;
    asked.push(key);
    if (broken) throw new Error("нет связи");
    const type = { A: 1, PTR: 12, TXT: 16 }[u.searchParams.get("type")];
    return new Response(JSON.stringify({ Status: 0, Answer: (ZONES[key] || []).map((data) => ({ type, data })) }));
  };
}
const ask = async (q) => (await onRequestGet({ request: new Request(`http://localhost/api/public/ip?q=${encodeURIComponent(q)}`), env: {} })).json();

test("ip: настоящие поля из ответов DNS", async () => {
  fakeDns();
  const d = await ask("8.8.8.8");
  assert.deepEqual(d.ptr, ["dns.google"]);
  assert.deepEqual(d.net, { asn: "15169", name: "GOOGLE, US", prefix: "8.8.8.0/24", country: "US", registry: "arin", allocated: "2023-12-28" });
});
test("ip: частный адрес не уходит во внешние сервисы", async () => {
  fakeDns(); asked.length = 0;
  assert.equal((await ask("192.168.1.10")).special, true);
  assert.equal(asked.length, 0);
});
test("ip: молчащий источник не выдаётся за «нет записи»", async () => {
  fakeDns(true);
  const d = await ask("8.8.8.8");
  assert.equal(d.ptr, null);
  assert.equal(d.net, null);
});
test("ip: мусор отклоняется, домен разрешается", async () => {
  fakeDns();
  for (const bad of ["", "999.1.1.1", "localhost", "a.com/path", "user@a.com", "123"]) assert.equal((await ask(bad)).ok, false, bad);
  assert.equal((await ask("example.test")).ip, "93.184.216.34");
  assert.equal(parseV4("1.2.3"), null);
  assert.equal(isSpecial([172, 32, 0, 1]), false);
});
test("ip: me отдаёт свой адрес и сеть, никого не спрашивая", async () => {
  fakeDns(); asked.length = 0;
  const request = new Request("https://x.test/api/public/ip?q=me", { headers: { "CF-Connecting-IP": "2001:db8::1" } });
  Object.defineProperty(request, "cf", { value: { asn: 64500, asOrganization: "Test Telecom" } });
  assert.deepEqual(await (await onRequestGet({ request, env: {} })).json(), { ok: true, ip: "2001:db8::1", org: "Test Telecom", asn: 64500 });
  assert.equal(asked.length, 0);
});
test("ip: раздел открыт всем, а сверх лимита отказ и наружу ничего не уходит", async () => {
  const get = (env) => onRequestGet({ request: new Request("https://x.test/api/public/ip?q=8.8.8.8"), env });
  const db = (count) => ({ DB: { prepare: () => ({ bind: () => ({ first: async () => ({ count }) }) }) } });
  fakeDns();
  assert.equal((await get(db(40))).status, 200);
  asked.length = 0;
  assert.equal((await get(db(41))).status, 429);
  assert.equal(asked.length, 0);
});
