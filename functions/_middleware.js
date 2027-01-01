// Страховка: служебные файлы проекта никогда не отдаются наружу.
// Основная защита: Pages отдаёт только папку dist/. Это правило закрывает пути даже тогда, когда по ошибке
// опубликована старая версия сайта или файл лежит в кэше: запрос получает 404 раньше, чем что-либо выдаётся.
import { SECURITY_HEADERS } from "./_lib/render.js";
import { mapPage } from "./_lib/academy.js";
import { SHARED_DOMAIN } from "./_lib/core.js";
import { countVisit, isPageView, maybeSendDigest } from "./_lib/visits.js";

const BLOCKED = /^\/(docs|migrations|scripts|content|node_modules|tests|functions|tmp|\.git|\.wrangler)(\/|$)|^\/(wrangler\.toml|package\.json|package-lock\.json|README\.md|\.dev\.vars|\.env)$/i;

// Старые адреса ведут на новые: инструменты теперь в /cyphern, «Советы» переехали в блог.
const MOVED = {
  "/decode": "/cyphern", "/decode/": "/cyphern", "/decode.html": "/cyphern",
  "/tools": "/cyphern", "/tools.html": "/cyphern", "/lab": "/cyphern", "/lab.html": "/cyphern", "/news": "/blog#tips",
};

// Академия живёт на поддомене academy.<сайт> того же проекта. Там открыты только академия, вход и аккаунт,
// остальные адреса ведут на основной сайт.
const ACADEMY_PATHS = /^\/((academy|obuna|assets|api)(\/|$)|(login|signup|welcome|forgot|reset|verify|account|mfa|terms|privacy)(\.html)?$|favicon\.ico$|robots\.txt$)/;

// Мини-игры живут на поддомене game.<сайт>: там только страница игр и её файлы, остальное ведёт на основной сайт.
const GAME_PATHS = /^\/(assets\/|favicon\.ico$|robots\.txt$)/;
const GAME_PAGE = /^\/game(\.html|\/)?$/;

// Временно отключённые страницы: 302, а не 301, чтобы браузеры не запомнили переезд навсегда.
const HIDDEN = { "/portfolio": "/contact", "/portfolio/": "/contact", "/portfolio.html": "/contact" };

// «/» поддомена игр отдаёт готовый dist/game.html. Тело берём у хранилища файлов, заголовки защиты ставим свои.
async function gamePage(env, request) {
  const file = await env.ASSETS.fetch(new URL("/game", request.url));
  return new Response(request.method === "HEAD" ? null : file.body, { status: file.status,
    headers: { ...SECURITY_HEADERS, "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" } });
}

export async function onRequest({ request, next, env, waitUntil }) {
  const url = new URL(request.url);
  const raw = url.pathname;
  const academy = url.hostname.startsWith("academy.");
  const read = request.method === "GET" || request.method === "HEAD";
  const to = (location) => new Response(null, { status: 302, headers: { ...SECURITY_HEADERS, Location: location, "Cache-Control": "no-store" } });
  const game = url.hostname.startsWith("game.");
  if (read && (url.hostname === SHARED_DOMAIN || url.hostname === `www.${SHARED_DOMAIN}`) && GAME_PAGE.test(raw)) return to(`https://game.${SHARED_DOMAIN}/`);
  if (game && !GAME_PATHS.test(raw) && raw !== "/") {
    if (!read) return new Response("Not found", { status: 404, headers: { ...SECURITY_HEADERS, "Cache-Control": "no-store" } });
    return to(GAME_PAGE.test(raw) ? "/" : `${url.protocol}//${url.host.slice("game.".length)}${raw}${url.search}`);
  }
  // Академия и подписка открываются только на поддомене: старые адреса основного сайта ведут туда.
  if (read && (url.hostname === SHARED_DOMAIN || url.hostname === `www.${SHARED_DOMAIN}`) && /^\/(academy|obuna)(\/|$)/.test(raw)) {
    const path = /^\/academy\/?$/.test(raw) ? "/" : raw;
    return to(`https://academy.${SHARED_DOMAIN}${path}${url.search}`);
  }
  // на поддомене карта курса живёт на «/», без второго «academy» в адресе
  if (read && academy && /^\/academy\/?$/.test(raw)) return to(`/${url.search}`);
  // поиск в шапке читает эти страницы через fetch: переезд на другой домен CSP не пропустит
  const searchFetch = request.headers.get("Sec-Fetch-Dest") === "empty" && (raw === "/cyphern" || raw === "/blog");
  if (academy && raw !== "/" && !searchFetch && !ACADEMY_PATHS.test(raw)) {
    const main = `${url.protocol}//${url.host.slice("academy.".length)}${raw}${url.search}`;
    return new Response(null, { status: 302, headers: { ...SECURITY_HEADERS, Location: main, "Cache-Control": "no-store" } });
  }
  if (Object.prototype.hasOwnProperty.call(MOVED, raw)) {
    return new Response(null, { status: 301, headers: { ...SECURITY_HEADERS, Location: MOVED[raw], "Cache-Control": "public, max-age=3600" } });
  }
  if (Object.prototype.hasOwnProperty.call(HIDDEN, raw)) {
    return new Response(null, { status: 302, headers: { ...SECURITY_HEADERS, Location: HIDDEN[raw], "Cache-Control": "no-store" } });
  }
  let decoded = raw;
  try { decoded = decodeURIComponent(raw); } catch { /* оставляем как есть */ }
  if (BLOCKED.test(raw) || BLOCKED.test(decoded)) {
    return new Response("Not found", { status: 404, headers: { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
  // главная поддомена — карта курса (next() не умеет подменить маршрут «/», поэтому страница собирается здесь)
  const home = academy && raw === "/" && (request.method === "GET" || request.method === "HEAD");
  const response = await (home ? mapPage(env, request) : game && raw === "/" ? gamePage(env, request) : next());
  // Счётчик посетителей и суточная сводка идут в фоне: страница не ждёт ни базу, ни Telegram.
  try {
    if (isPageView(request, response)) {
      waitUntil(countVisit(env, request));
      waitUntil(maybeSendDigest(env));
    }
  } catch (_) { /* счётчик не должен влиять на ответ сайта */ }
  return response;
}
