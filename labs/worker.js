// Учебные лаборатории на случайных поддоменах: https://<32 знака>.cyberzen.website
// Уязвимость имитируется: введённое никуда не выполняется, настоящей базы пользователей здесь нет.
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ADMIN = "admin@cz-shop.lab";

// Что «ответила бы база» на запрос, склеенный из строк.
export function login(email, password) {
  const query = `SELECT * FROM users WHERE email = '${email}' AND password = '${password}'`;
  const bypass = /^admin@cz-shop\.lab'\s*(--|#|\/\*)/i.test(email) || /^[^']*'\s*or\s+(true|(\d+)\s*=\s*\2|'([^']*)'\s*=\s*'\3'?)\s*(--|#|\/\*)/i.test(email);
  if (bypass) return { ok: true, query };
  const broken = email.includes("'") && !/(--|#|\/\*)/.test(email) && (query.split("'").length - 1) % 2 === 1;
  return { ok: false, query, error: broken ? "SQLITE_ERROR: unrecognized token" : "Invalid email or password" };
}

const STYLE = "body{margin:0;background:#f4f2ee;color:#1d1d22;font:16px/1.55 system-ui,sans-serif}header{background:#1d1d22;color:#fff;padding:.9rem 1.25rem;display:flex;gap:1.25rem}header a{color:#fff}main{max-width:34rem;margin:2rem auto;padding:0 1.25rem}input{display:block;box-sizing:border-box;width:100%;padding:.55rem;margin:.25rem 0 1rem;font:inherit}button{padding:.6rem 1.4rem;font:inherit;background:#1d1d22;color:#fff;border:0;cursor:pointer}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#1d1d22;color:#9ef29e;padding:.75rem}li{margin:.5rem 0}.err{color:#b00012}";

function page(title, body, status = 200) {
  return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} — CZ Shop (training lab)</title><style>${STYLE}</style></head><body><header><b>CZ Shop</b><a href="/">Products</a><a href="/login">Sign in</a></header><main>${body}<p><small>Training lab. Nothing here is real.</small></p></main></body></html>`, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}

const home = () => page("Products", `<h1>Products</h1><ul><li><b>Lock pick set</b>, $12<br><small>Review by jane@cz-shop.lab: "arrived fast"</small></li><li><b>USB data blocker</b>, $7<br><small>Reply from the shop administrator ${ADMIN}: "thank you!"</small></li></ul>`);

const form = (extra = "") => `<h1>Sign in</h1>${extra}<form method="post" action="/login"><label>Email<input name="email" type="text" maxlength="200" autocomplete="off" required></label><label>Password<input name="password" type="password" maxlength="200" required></label><button type="submit">Sign in</button></form>`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const id = url.hostname.split(".")[0];
    // всё, что не похоже на лабораторию (например www), уходит дальше без изменений
    if (!/^[0-9a-f]{32}$/.test(id)) return fetch(request);
    const lab = await env.DB.prepare("SELECT flag FROM lab_instances WHERE id = ?1 AND expires_at > ?2").bind(id, Math.floor(Date.now() / 1000)).first();
    if (!lab) return page("Expired", "<h1>This lab has expired</h1><p>Go back to the lesson and start a new one.</p>", 404);
    if (url.pathname === "/") return home();
    if (url.pathname !== "/login") return page("Not found", "<h1>Not found</h1>", 404);
    if (request.method !== "POST") return page("Sign in", form());
    if (Number(request.headers.get("Content-Length") || 0) > 4000) return page("Too large", "<h1>Too large</h1>", 413);
    const data = new URLSearchParams((await request.text()).slice(0, 4000));
    const r = login((data.get("email") || "").slice(0, 200), (data.get("password") || "").slice(0, 200));
    if (r.ok) return page("Admin", `<h1>Welcome, ${ADMIN}</h1><p>You signed in without the password. Your flag:</p><pre>${esc(lab.flag)}</pre>`);
    // подробная ошибка с запросом — тоже уязвимость: по ней видно, как склеивается SQL
    const debug = r.error.startsWith("SQLITE") ? `<pre>${esc(r.query)}</pre>` : "";
    return page("Sign in", form(`<p class="err">${esc(r.error)}</p>${debug}`));
  },
};
