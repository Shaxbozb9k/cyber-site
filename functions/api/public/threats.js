// GET /api/public/threats — данные для глобуса CYPHERN о настоящих кибератаках.
// Если задан секрет CF_RADAR_TOKEN (право «Radar Read»), берём пары «откуда → куда» из Cloudflare Radar (атаки L7 за сутки).
// Без токена — свежие случаи атак шифровальщиков из ransomware.live: в какой стране пострадавший и какая группировка.
// Браузер сам к источникам не ходит. Названия и сайты пострадавших наружу не отдаются.
import { json } from "../../_lib/core.js";

const RADAR = "https://api.cloudflare.com/client/v4/radar/attacks/layer7/top/attacks?dateRange=1d&limit=20&format=JSON";
const VICTIMS = "https://api.ransomware.live/v2/recentvictims";
const CODE = /^[A-Z]{2}$/;

async function getJson(url, headers = {}) {
  const r = await fetch(url, { headers: { "User-Agent": "threat-globe", ...headers }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function fromRadar(token) {
  const data = await getJson(RADAR, { Authorization: `Bearer ${token}` });
  const items = (data.result?.top_0 || [])
    .map((x) => ({ from: x.originCountryAlpha2, to: x.targetCountryAlpha2, value: Number(x.value) }))
    .filter((x) => CODE.test(x.from) && CODE.test(x.to) && x.value > 0);
  if (!items.length) throw new Error("empty");
  return { source: "Cloudflare Radar", url: "https://radar.cloudflare.com/security/application-layer", unit: "percent", items };
}

async function fromVictims() {
  const list = (await getJson(VICTIMS))
    .map((x) => ({ code: String(x.country || "").toUpperCase(), at: String(x.discovered || ""), group: String(x.group || "").slice(0, 40) }))
    .filter((x) => CODE.test(x.code))
    .sort((a, b) => b.at.localeCompare(a.at));
  if (!list.length) throw new Error("empty");
  const countries = new Map();
  for (const x of list) countries.set(x.code, (countries.get(x.code) || 0) + 1);
  const items = [...countries].map(([from, value]) => ({ from, value })).sort((a, b) => b.value - a.value);
  const latest = list.slice(0, 3).map(({ code, group, at }) => ({ code, group, at }));
  return { source: "ransomware.live", url: "https://www.ransomware.live/", unit: "victims", total: list.length, items, latest };
}

export async function onRequestGet({ request, env, waitUntil }) {
  // Cache API не хранит 502, поэтому неудача лежит в кеше под статусом 200; статус возвращается при выдаче.
  // ответ кешируется на час: источники опрашиваются редко, сколько бы ни было посетителей
  const cache = globalThis.caches?.default;
  const key = new Request(new URL("/api/public/threats", request.url).href);
  const hit = cache && (await cache.match(key));
  if (hit) return hit.headers.get("Cache-Control") === "public, max-age=300" ? new Response(hit.body, { status: 502, headers: hit.headers }) : hit;

  let data = null;
  if (env.CF_RADAR_TOKEN) data = await fromRadar(env.CF_RADAR_TOKEN).catch(() => null);
  if (!data) data = await fromVictims().catch(() => null);
  if (!data) {
    // неудачу тоже кешируем, но ненадолго: источник, который лежит, не нужно дёргать на каждом визите
    const fail = json({ error: "unavailable" }, 502, { "Cache-Control": "public, max-age=300" });
    if (cache) waitUntil(cache.put(key, new Response(fail.clone().body, { status: 200, headers: fail.headers })));
    return fail;
  }

  const response = json({ ...data, updated: new Date().toISOString() }, 200, { "Cache-Control": "public, max-age=3600" });
  if (cache) waitUntil(cache.put(key, response.clone()));
  return response;
}
