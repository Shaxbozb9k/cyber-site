// Переводчик интерфейса: EN (по умолчанию), UZ, RU. Исходный язык в коде и разметке — русский.
// Переводятся только строки, дословно совпадающие со словарём (i18n-dict.js) или с его шаблоном вида «…${}…».
// Подключается в <head> без defer: текст переводится по мере разбора страницы, до первого показа.
(() => {
  const LANGS = ["en", "ru", "uz"];
  const saved = /(?:^|;\s*)cz_lang=(en|ru|uz)\b/.exec(document.cookie);
  const lang = location.pathname.startsWith("/admin") ? "ru" : saved ? saved[1] : "en"; // админка остаётся русской
  const root = document.documentElement;
  root.lang = lang;

  const CYR = /[А-Яа-яЁё]/;
  const HOLE = /\$\{\}|\{[a-z]+\}/g;
  const exact = new Map(), patterns = [];
  const col = lang === "uz" ? 2 : 1;
  for (const row of lang === "ru" ? [] : window.CZ_DICT || []) {
    const ru = row[0], to = row[col];
    const parts = ru.split(HOLE);
    if (parts.length === 1) { exact.set(ru, to); continue; }
    const re = new RegExp("^" + parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("([\\s\\S]*?)") + "$");
    patterns.push({ re, to, weight: parts.join("").length });
  }
  patterns.sort((a, b) => b.weight - a.weight);

  function lookup(key, depth) {
    if (exact.has(key)) return exact.get(key);
    // в словаре «частая цель…», а на странице та же фраза с большой буквы
    const low = key.charAt(0).toLowerCase() + key.slice(1);
    if (low !== key && exact.has(low)) { const t = exact.get(low); return t.charAt(0).toUpperCase() + t.slice(1); }
    // значки до и после названия: «✓ Пароль», «Шифры ✗»
    const mark = /^([✓✗!•>] )([\s\S]+)$/.exec(key);
    if (mark) { const t = lookup(mark[2], depth); if (t !== null) return mark[1] + t; }
    const tail = /^([\s\S]+?)( [✓✗→])$/.exec(key);
    if (tail) { const t = lookup(tail[1], depth); if (t !== null) return t + tail[2]; }
    if (depth > 3) return null;
    // Составные строки («…; …», «SSH: описание. оговорка») переводятся по частям, но только если переводятся все части.
    for (const sep of ["; ", ". ", ": ", ", "]) {
      const parts = key.split(sep);
      if (parts.length < 2) continue;
      const done = parts.map((p) => (CYR.test(p) ? lookup(p, depth + 1) ?? lookup(p + ".", depth + 1)?.replace(/\.$/, "") ?? null : p));
      if (!done.includes(null)) return done.join(sep);
    }
    for (const p of patterns) {
      const m = p.re.exec(key);
      if (!m) continue;
      let i = 0;
      return p.to.replace(HOLE, () => tr(m[++i] ?? "", depth + 1));
    }
    return null;
  }

  // Перевод строки с сохранением пробелов по краям. Без перевода возвращает исходную.
  function tr(text, depth = 0) {
    if (lang === "ru" || typeof text !== "string" || !CYR.test(text)) return text;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
    const found = lookup(m[2].replace(/\s+/g, " "), depth);
    return found === null ? text : m[1] + found + m[3];
  }

  // тексты из базы и то, что набрал человек, не трогаются
  const SKIP = "script,style,textarea,[data-noi18n],.prose,.prose-p,.post-title,.post-sum";
  const ATTRS = ["placeholder", "aria-label", "title", "alt", "content"];

  function text(node) {
    if (!node.parentElement || node.parentElement.closest(SKIP)) return;
    const next = tr(node.nodeValue);
    if (next !== node.nodeValue) node.nodeValue = next;
  }
  function attrs(el) {
    if (el.closest("[data-noi18n]")) return;
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (v === null) continue;
      const next = tr(v);
      if (next !== v) el.setAttribute(a, next);
    }
  }
  function walk(node) {
    if (node.nodeType === 3) return text(node);
    if (node.nodeType !== 1) return;
    attrs(node);
    for (const el of node.querySelectorAll("*")) attrs(el);
    const it = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let n = it.nextNode(); n; n = it.nextNode()) text(n);
  }

  if (lang !== "ru") {
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === "characterData") text(m.target);
        else if (m.type === "attributes") attrs(m.target);
        else m.addedNodes.forEach(walk);
      }
    }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  // Кнопки выбора языка: выбор хранится в cookie (его читает и сервер), страница открывается заново.
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.("button[data-set-lang]");
    if (!b || !LANGS.includes(b.dataset.setLang) || b.dataset.setLang === lang) return;
    document.cookie = `cz_lang=${b.dataset.setLang}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    location.reload();
  });
  document.addEventListener("DOMContentLoaded", () => {
    if (lang !== "ru") walk(root);
    for (const b of document.querySelectorAll("button[data-set-lang]")) b.setAttribute("aria-pressed", String(b.dataset.setLang === lang));
  });

  window.CZLang = lang;
  window.CZtr = tr;
})();
