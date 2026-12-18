// Страховка: служебные файлы проекта никогда не отдаются наружу.
// Основная защита: Pages отдаёт только папку dist/. Это правило закрывает пути даже тогда, когда по ошибке
// опубликована старая версия сайта или файл лежит в кэше: запрос получает 404 раньше, чем что-либо выдаётся.
import { SECURITY_HEADERS } from "./_lib/render.js";
import { countVisit, isPageView, maybeSendDigest } from "./_lib/visits.js";

const BLOCKED = /^\/(docs|migrations|scripts|content|node_modules|tests|functions|tmp|\.git|\.wrangler)(\/|$)|^\/(wrangler\.toml|package\.json|package-lock\.json|README\.md|\.dev\.vars|\.env)$/i;

// Старые адреса ведут на новые: инструменты теперь в /cyphern, «Советы» переехали в блог.
const MOVED = {
  "/decode": "/cyphern", "/decode/": "/cyphern", "/decode.html": "/cyphern",
  "/tools": "/cyphern", "/tools.html": "/cyphern", "/lab": "/cyphern", "/lab.html": "/cyphern", "/news": "/blog#tips",
};

// Временно отключённые страницы: 302, а не 301, чтобы браузеры не запомнили переезд навсегда.
const HIDDEN = { "/portfolio": "/contact", "/portfolio/": "/contact", "/portfolio.html": "/contact" };

export async function onRequest({ request, next, env, waitUntil }) {
  const raw = new URL(request.url).pathname;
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
  const response = await next();
  // Счётчик посетителей и суточная сводка идут в фоне: страница не ждёт ни базу, ни Telegram.
  try {
    if (isPageView(request, response)) {
      waitUntil(countVisit(env, request));
      waitUntil(maybeSendDigest(env));
    }
  } catch (_) { /* счётчик не должен влиять на ответ сайта */ }
  return response;
}
