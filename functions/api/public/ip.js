// GET /api/public/ip?q=8.8.8.8 — настоящие сведения об IPv4-адресе (или домене) для команды ip в CYPHERN.
// Источники: DNS-over-HTTPS Cloudflare (A и PTR) и DNS-сервис Team Cymru (чей это блок адресов).
// Ничего не выдумываем: нет записи — так и пишем, источник не ответил — тоже.
import { json, fail, allow, clientIp, getSession } from "../../_lib/core.js";

const DOH = "https://cloudflare-dns.com/dns-query";

export function parseV4(s) {
  const p = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  const o = p && p.slice(1).map(Number);
  return o && o.every((n) => n <= 255) ? o : null;
}
// частные, служебные и зарезервированные: в открытых базах их нет и наружу о них не спрашиваем
export function isSpecial([a, b, c]) {
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113);
}

// null — источник не ответил; [] — записи нет
async function dns(name, type) {
  try {
    const r = await fetch(`${DOH}?name=${encodeURIComponent(name)}&type=${type}`, { headers: { Accept: "application/dns-json" }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const d = await r.json();
    if (d.Status !== 0 && d.Status !== 3) return null;
    const code = { A: 1, PTR: 12, TXT: 16 }[type];
    return (d.Answer || []).filter((x) => x.type === code).map((x) => String(x.data).replace(/^"|"$/g, "").replace(/\.$/, ""));
  } catch (_) {
    return null;
  }
}
const fields = (rows) => (rows && rows.length ? rows[0].split("|").map((x) => x.trim()) : null);

// CYPHERN ещё не запущен: снаружи поиск доступен только админу, прошедшему второй шаг
async function mayUse(env, request) {
  if (["localhost", "127.0.0.1"].includes(new URL(request.url).hostname)) return true;
  const s = await getSession(env, request);
  return !!(s && s.user.admin && s.user.mfa === "ok");
}

export async function onRequestGet({ request, env }) {
  if (!(await mayUse(env, request))) return fail("CYPHERN ещё не запущен", 403);
  const q = (new URL(request.url).searchParams.get("q") || "").trim().toLowerCase();
  if (!q || q.length > 253) return fail("Введи IPv4-адрес или домен.");
  let octets = parseV4(q), domain = null, all = null;
  if (!octets) {
    let host = "";
    try { host = new URL(`http://${q}`).hostname; } catch (_) { /* не домен */ }
    // только чистое имя: без пути, порта, логина; цифровые «домены» URL превращает в IP, такие не берём
    if (/[\/\\:@?#\s]/.test(q) || !/^([a-z0-9_-]{1,63}\.)+[a-z][a-z0-9-]{1,62}$/.test(host)) return fail("Это не IPv4-адрес и не домен.");
    domain = host;
  }
  if (env.DB && !(await allow(env, `iplookup:${clientIp(request)}`, 40, 600))) return fail("Слишком много запросов. Подожди несколько минут.", 429);
  if (domain) {
    all = await dns(domain, "A");
    if (all === null) return fail("DNS не ответил. Попробуй ещё раз.", 502);
    if (!all.length) return fail("У этого домена нет IPv4-записи.", 404);
    octets = parseV4(all[0]);
    if (!octets) return fail("DNS вернул непонятный ответ.", 502);
  }
  const ip = octets.join(".");
  const base = { ok: true, ip, domain, addresses: all };
  if (isSpecial(octets)) return json({ ...base, special: true });

  const rev = [...octets].reverse().join(".");
  const [ptr, origin] = await Promise.all([dns(`${rev}.in-addr.arpa`, "PTR"), dns(`${rev}.origin.asn.cymru.com`, "TXT")]);
  const o = fields(origin); // ASN | блок | страна | реестр | дата
  const asn = o && /^\d+/.exec(o[0])?.[0];
  const names = asn ? await dns(`AS${asn}.asn.cymru.com`, "TXT") : [];
  const n = fields(names); // ASN | страна | реестр | дата | название
  return json({
    ...base,
    ptr: ptr === null ? null : ptr,
    net: origin === null ? null : o ? { asn, name: (n && n[4]) || "", prefix: o[1], country: o[2], registry: o[3], allocated: o[4] } : {},
  });
}
