// Многошаговая веб-цель экзамена: подсказка в скрипте страницы → открытый API → токен сброса → служебный раздел
// → обход каталога. Уязвимости имитируются, настоящих файлов и пользователей нет.
// Все адреса, имена и пути приходят из сценария экзамена в базе (cfg), в репозитории их нет.
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hash = async (text) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);

const plain = (body, type = "text/plain", status = 200) => new Response(body, {
  status,
  headers: { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" },
});
const json = (data, status = 200) => plain(JSON.stringify(data, null, 1), "application/json", status);

// путь внутри выдуманной файловой системы
const resolve = (base, name) => {
  const out = base.split("/").filter(Boolean);
  for (const part of name.split("/")) {
    if (part === "..") out.pop();
    else if (part && part !== ".") out.push(part);
  }
  return `/${out.join("/")}`;
};

export async function portal(request, url, flag, cfg, page) {
  const missing = () => page("Not found", "<h1>Not found</h1>", 404);
  const at = url.pathname;
  const [token, session] = await Promise.all([hash(`${flag}:reset`), hash(`${flag}:session`)]);
  const inside = new RegExp(`(?:^|;\\s*)desk=${session}(?:;|$)`).test(request.headers.get("Cookie") || "");
  const target = cfg.people.find((p) => p.target);

  if (at === "/") {
    return page(cfg.title, `<h1>${esc(cfg.title)}</h1><ul>${cfg.goods.map((g) => `<li>${esc(g)}</li>`).join("")}</ul><p><a href="/about">About us</a></p><script src="${esc(cfg.js)}"></script>`);
  }
  if (at === "/about") return page("About", `<h1>About</h1><p>${esc(cfg.about)}</p>`);
  if (at === "/robots.txt") return plain(`User-agent: *\n${cfg.robots.map((p) => `Disallow: ${p}`).join("\n")}\n`);
  if (at === cfg.js) {
    return plain(`const API="${cfg.api}";\nfunction staffCard(id){return fetch(API+id).then(r=>r.json())}\nfunction recover(email,token,password){return fetch("${cfg.reset}",{method:"POST",body:new URLSearchParams({email,token,password})})}\n`, "text/javascript");
  }
  if (at.startsWith(cfg.api)) {
    // доступ не проверяется: любую карточку отдают гостю
    const who = cfg.people.find((p) => String(p.id) === at.slice(cfg.api.length));
    if (!who) return json({ error: "not found" }, 404);
    const { target: mine, ...card } = who;
    return json({ ...card, recovery_token: mine ? token : await hash(`${flag}:old:${who.id}`) });
  }
  if (at === cfg.reset) {
    if (request.method !== "POST") return json({ error: "POST email, token, password" }, 405);
    const data = new URLSearchParams((await request.text()).slice(0, 2000));
    if (data.get("email") !== target.email || data.get("token") !== token) return json({ error: "token is expired or does not match" }, 403);
    if ((data.get("password") || "").length < 6) return json({ error: "password is too short" }, 400);
    const ok = json({ status: "password changed", next: cfg.desk });
    ok.headers.append("Set-Cookie", `desk=${session}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=3600`);
    return ok;
  }
  if (at === cfg.desk || at === cfg.file) {
    if (!inside) return page("Forbidden", "<h1>403 Forbidden</h1><p>Staff only.</p>", 403);
    if (at === cfg.desk) {
      return page("Desk", `<h1>Support desk</h1><ul>${Object.keys(cfg.reports).map((n) => `<li><a href="${esc(cfg.file)}?file=${esc(n)}">${esc(n)}</a></li>`).join("")}</ul>`);
    }
    // фильтр убирает «../» только один раз
    const name = (url.searchParams.get("file") || "").slice(0, 200).replaceAll("../", "");
    const path = resolve(cfg.base, name);
    if (path === cfg.secret) return plain(cfg.secretText.replace("__FLAG__", () => flag));
    const report = Object.entries(cfg.reports).find(([n]) => resolve(cfg.base, n) === path);
    return report ? plain(report[1]) : plain(`cannot read ${path}`, "text/plain", 404);
  }
  return missing();
}
