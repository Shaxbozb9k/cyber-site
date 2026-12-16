// /app — страница мини-приложения владельца (Telegram Mini App). Это пустая оболочка: данных в ней нет,
// их страница запрашивает у /api/tgapp/* с подписью Telegram, которую получает от самого Telegram в адресе после «#».
//
// Заголовки здесь свои (у остальных страниц общие, см. _lib/render.js), потому что страницу открывает Telegram:
//  - frame-ancestors разрешает показ только внутри telegram.org (Telegram Web открывает мини-приложения во фрейме);
//  - никаких внешних скриптов и стилей: script-src и style-src только 'self'. Скрипт Telegram не подключается,
//    данные запуска страница читает из адреса сама (подробности в assets/js/tgapp.js);
//  - страницу нельзя кэшировать и индексировать.
import { ASSET_V } from "./_lib/shell.js";

const HTML = `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="robots" content="noindex, nofollow">
  <meta name="color-scheme" content="light dark">
  <title>CyberZen: панель</title>
  <link rel="icon" href="data:,">
  <link rel="stylesheet" href="/assets/css/tgapp.css?v=${ASSET_V}">
  <link rel="stylesheet" href="/assets/css/tgkit.css?v=${ASSET_V}">
</head>
<body>
  <div id="app"><p class="boot">Загрузка…</p></div>
  <noscript><p class="boot">Нужен JavaScript.</p></noscript>
  <script src="/assets/js/tgkit.js?v=${ASSET_V}" defer></script>
  <script src="/assets/js/tgapp3d.js?v=${ASSET_V}" defer></script>
  <script src="/assets/js/tgapp.js?v=${ASSET_V}" defer></script>
</body>
</html>
`;

export async function onRequest({ request }) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  const https = new URL(request.url).protocol === "https:";
  const csp = [
    "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:", "connect-src 'self'",
    "base-uri 'none'", "form-action 'none'", "frame-ancestors https://*.telegram.org https://telegram.org",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
  return new Response(request.method === "HEAD" ? null : HTML, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": csp,
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    },
  });
}
