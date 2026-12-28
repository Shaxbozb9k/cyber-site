// Сборка HTML на сервере: каркас страницы, экранирование, санитайзер HTML из админки, защитные заголовки.
import { ASSET_V, SHELL } from "./shell.js";

export const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// _headers Cloudflare Pages не применяется к ответам Functions, поэтому те же заголовки задаются здесь.
export const SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; " +
    "img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; " +
    "upgrade-insecure-requests",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};

export function htmlResponse(html, status = 200, request) {
  const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", ...SECURITY_HEADERS };
  return new Response(request && request.method === "HEAD" ? null : html, { status, headers });
}

// Вставка в каркас за один проход: значения не просматриваются повторно, поэтому «{{BODY}}» в заголовке статьи ничего не ломает.
export function layout(request, env, { title, desc, body, active = "", canonical = "", noindex = false, scripts = [] }) {
  const origin = (env.SITE_ORIGIN || new URL(request.url).origin).replace(/\/$/, "");
  const map = {
    TITLE: esc(title),
    DESC: esc(desc),
    CANON: esc(origin + canonical),
    BODY: body,
    ROBOTS: noindex ? '  <meta name="robots" content="noindex">\n' : "",
    SCRIPTS: scripts.map((s) => `  <script src="/assets/js/${esc(s)}?v=${ASSET_V}" defer></script>`).join("\n"),
  };
  return SHELL.replace(/\{\{(\w+)\}\}/g, (m, k) => {
    if (k.startsWith("CUR_")) return k === "CUR_" + active ? ' aria-current="page"' : "";
    return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : m;
  });
}

export const fmtDate = (iso) => {
  const [y, m, d] = String(iso).split("-");
  return `${d}.${m}.${y}`;
};

// Адрес из настроек: только http(s). Иначе вместо ссылки ничего не выводится.
// Условие «статья видна на сайте»: опубликована И её дата уже наступила.
// «Сегодня» считается по Ташкенту (UTC+5, без перехода на летнее время), поэтому статья с завтрашней датой
// выходит в полночь по местному времени. Одно условие на все места (блог, статья, главная, sitemap), чтобы они не разошлись.
export const VISIBLE_POST = "published = 1 AND post_date <= date('now', '+5 hours')";

export const safeUrl = (u) => (typeof u === "string" && /^https?:\/\/[^\s"'<>]{1,500}$/i.test(u.trim()) ? u.trim() : "");

// ---------- санитайзер HTML ----------
// Контент пишет администратор, но на странице он всё равно проходит белый список: если аккаунт
// когда-нибудь окажется в чужих руках, это не даст внедрить скрипт. Разрешены только перечисленные теги;
// у ссылок оставляется лишь href со схемой http, https, mailto, либо адрес внутри сайта.
const ALLOWED = new Set([
  "p", "br", "hr", "h2", "h3", "h4", "ul", "ol", "li", "strong", "b", "em", "i", "code", "pre", "blockquote",
  "a", "table", "thead", "tbody", "tr", "th", "td", "img",
]);
const VOID = new Set(["br", "hr", "img"]);
const DROP_WITH_CONTENT = /<(script|style|iframe|object|embed|template|noscript|svg|math|form|textarea|title|head)\b[\s\S]*?(?:<\/\1\s*>|$)/gi;

// Только пять базовых сущностей: числовые (&#106;) намеренно не раскрываются, чтобы ими нельзя было спрятать схему.
const decodeBasic = (s) =>
  s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function safeHref(raw) {
  const v = decodeBasic(raw).trim();
  if (/[\u0000- \u007F]/.test(v)) return null; // пробелы и управляющие символы в адресе не нужны
  if (/^(https?:\/\/|mailto:|#)/i.test(v)) return v;
  if (v.startsWith("/") && !v.startsWith("//")) return v;
  return null;
}

export function sanitize(input) {
  let src = String(input ?? "").replace(/<!--[\s\S]*?(?:-->|$)/g, "").replace(DROP_WITH_CONTENT, "");
  const parts = src.split("<");
  let out = parts[0];
  for (let i = 1; i < parts.length; i++) {
    const chunk = parts[i];
    const m = /^(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/.exec(chunk);
    if (!m) { out += "&lt;" + chunk; continue; } // одиночный «<» в тексте
    const [whole, slash, nameRaw, attrs] = m;
    const name = nameRaw.toLowerCase();
    const rest = chunk.slice(whole.length);
    if (!ALLOWED.has(name)) { out += rest; continue; } // чужой тег отбрасывается, текст остаётся
    if (slash) { out += VOID.has(name) ? "" : `</${name}>`; out += rest; continue; }
    let tag = `<${name}`;
    if (name === "img") {
      // только свои схемы и картинки к урокам: чужой адрес или обработчик сюда не пройдёт
      const src = /\bsrc\s*=\s*"(\/assets\/lessons\/[a-z0-9-]+\.(?:svg|png|jpg|webp))"/.exec(attrs)?.[1];
      if (!src) { out += rest; continue; }
      tag += ` src="${src}" alt="${esc(/\balt\s*=\s*"([^"<>&]*)"/.exec(attrs)?.[1] || "")}" loading="lazy"`;
    }
    if (name === "a") {
      const am = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(attrs);
      const href = am ? safeHref(am[1] ?? am[2] ?? am[3] ?? "") : null;
      if (href) {
        tag += ` href="${esc(href)}"`;
        if (/^https?:/i.test(href)) tag += ' rel="noopener noreferrer"';
      }
    }
    out += tag + ">" + rest;
  }
  return out;
}
