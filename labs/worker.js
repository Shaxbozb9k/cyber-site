// Учебные лаборатории на случайных поддоменах: https://<32 знака>.cyberzen.website
// Уязвимость имитируется: введённое никуда не выполняется, настоящей базы пользователей здесь нет.
import { portal } from "./portal.js";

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
  return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} — CyberZen lab (training)</title><style>${STYLE}</style></head><body><header><b>CyberZen lab</b><a href="/">Start</a></header><main>${body}<p><small>Training lab. Nothing here is real.</small></p></main></body></html>`, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}

const home = () => page("Products", `<h1>Products</h1><ul><li><b>Lock pick set</b>, $12<br><small>Review by jane@cz-shop.lab: "arrived fast"</small></li><li><b>USB data blocker</b>, $7<br><small>Reply from the shop administrator ${ADMIN}: "thank you!"</small></li></ul><p><a href="/login">Sign in</a></p>`);

const form = (extra = "") => `<h1>Sign in</h1>${extra}<form method="post" action="/login"><label>Email<input name="email" type="text" maxlength="200" autocomplete="off" required></label><label>Password<input name="password" type="password" maxlength="200" required></label><button type="submit">Sign in</button></form>`;

const win = (flag, why) => page("Solved", `<h1>Solved</h1><p>${why}</p><pre>${esc(flag)}</pre>`);
const notFound = () => page("Not found", "<h1>Not found</h1>", 404);
const posted = async (request) => new URLSearchParams((await request.text()).slice(0, 4000));
const signIn = (extra = "") => page("Sign in", form(extra));
const files = (names) => page("Index of /ftp", `<h1>Index of /ftp</h1><ul>${names.map((n) => `<li><a href="/ftp/${n}">${n}</a></li>`).join("")}</ul>`);
const feedback = (extra = "") => page("Feedback", `<h1>Customer feedback</h1>${extra}<form method="post" action="/feedback"><label>Comment<input name="comment" maxlength="200" required></label><p>Rating: ${[1, 2, 3, 4, 5].map((n) => `<label style="display:inline"><input style="display:inline;width:auto" type="radio" name="rating" value="${n}" required> ${n}</label> `).join("")}</p><button type="submit">Send</button></form>`);
// пароль admin123, записанный слабым хешем
const WEAK_HASH = "0192023a7bbd73250516f069df18b500";

// Данные защитных лабораторий: тревоги, события и письма. Всё выдуманное, адреса из учебных диапазонов.
const ALERTS = [
  ["Failed logins: user anna", "09:02 anna  10.0.0.15  FAILED (wrong password)\n09:02 anna  10.0.0.15  FAILED (wrong password)\n09:03 anna  10.0.0.15  SUCCESS"],
  ["Failed logins: user admin", "03:05 admin  203.0.113.45  FAILED  x 312 in 4 minutes\n03:09 admin  203.0.113.45  SUCCESS"],
  ["High CPU on a workstation", "12:00 PC-07  process: antivirus.exe  task: scheduled weekly scan  CPU 96%"],
  ["New administrator account", "03:12 account 'support1' created and added to Administrators\nby: admin  source: 203.0.113.45"],
  ["Large data transfer", "01:00 SRV-FILES -> SRV-BACKUP (10.0.0.9)  40 GB  job: nightly-backup (runs every day at 01:00)"],
];
const LOGS = [
  "01:12:04 sshd Failed password for root from 192.0.2.7",
  "01:12:06 sshd Failed password for root from 192.0.2.7",
  "01:12:09 sshd Failed password for admin from 192.0.2.7",
  "01:12:11 sshd Failed password for test from 192.0.2.7",
  "01:40:00 cron backup job finished",
  "02:03:15 sshd Accepted publickey for anna from 10.0.0.15",
  "02:10:51 sshd Failed password for deploy from 198.51.100.23",
  "02:10:53 sshd Failed password for deploy from 198.51.100.23",
  "02:10:55 sshd Failed password for deploy from 198.51.100.23",
  "02:10:58 sshd Failed password for deploy from 198.51.100.23",
  "02:11:02 sshd Accepted password for deploy from 198.51.100.23",
  "02:11:40 sudo deploy : COMMAND=/usr/bin/cat /etc/shadow",
  "02:13:05 sudo deploy : COMMAND=/usr/bin/cp /var/backups/customers.sql /tmp/.c",
  "02:14:30 sshd deploy from 198.51.100.23: sftp download /tmp/.c (original name customers.sql)",
  "02:15:02 sshd Disconnected from user deploy 198.51.100.23",
  "03:00:00 cron logrotate finished",
  "03:22:47 sshd Failed password for root from 192.0.2.7",
  "08:59:12 sshd Accepted publickey for anna from 10.0.0.15",
];
const MAILS = [
  ["Anna from HR &lt;anna@cz-shop.lab&gt;", "Team meeting on Friday", "Return-Path: <anna@cz-shop.lab>\nSPF: pass\nDKIM: pass (cz-shop.lab)", "Hi all, we meet on Friday at 11:00 in the big room."],
  ["Billing &lt;billing@hosting.example&gt;", "Your invoice for December", "Return-Path: <billing@hosting.example>\nSPF: pass\nDKIM: pass (hosting.example)", "Your invoice is ready in your account. No action is needed."],
  ["CyberZen IT &lt;it@cz-shop.lab&gt;", "URGENT: your password expires today", "Return-Path: <bounce@cz-sh0p.help>\nSPF: fail\nDKIM: none\nReply-To: it-desk@cz-sh0p.help", 'Sign in within 1 hour or lose access: <u>https://portal.cz-shop.lab</u><br><small>The link really points to: http://cz-sh0p.help/login</small>'],
  ["Bob &lt;bob@partner.example&gt;", "Photos from the conference", "Return-Path: <bob@partner.example>\nSPF: pass\nDKIM: pass (partner.example)", "Great to see you there. I put the photos in our shared folder."],
];

// У каждой лаборатории свой учебный сайт. Уязвимости имитируются: чужой код не выполняется.
export const LABS = {
  async sqli(request, url, flag) {
    if (url.pathname === "/") return home();
    if (url.pathname !== "/login") return notFound();
    if (request.method !== "POST") return signIn();
    const data = await posted(request);
    const r = login((data.get("email") || "").slice(0, 200), (data.get("password") || "").slice(0, 200));
    if (r.ok) return win(flag, `Welcome, ${ADMIN}. You signed in without the password.`);
    // подробная ошибка с запросом — тоже уязвимость: по ней видно, как склеивается SQL
    const debug = r.error.startsWith("SQLITE") ? `<pre>${esc(r.query)}</pre>` : "";
    return signIn(`<p class="err">${esc(r.error)}</p>${debug}`);
  },
  async basket(request, url, flag) {
    if (url.pathname === "/") return page("Shop", `<h1>You are signed in as guest</h1><p><a href="/basket/7">My basket</a></p>`);
    const n = /^\/basket\/(\d{1,3})$/.exec(url.pathname)?.[1];
    if (!n) return notFound();
    if (n === "1") return win(flag, `This is the basket of ${ADMIN}, and the server showed it to a guest.`);
    return page("Basket", `<h1>Basket ${n}</h1><ul><li>${n === "7" ? "USB data blocker" : "Another customer's sticker pack"}</li></ul>`);
  },
  async weakpass(request, url, flag) {
    if (url.pathname === "/") return home();
    if (url.pathname !== "/login") return notFound();
    if (request.method !== "POST") return signIn();
    const data = await posted(request);
    return data.get("email") === ADMIN && data.get("password") === "admin123" ? win(flag, "The administrator used one of the most common passwords.") : signIn('<p class="err">Invalid email or password</p>');
  },
  async domxss(request, url, flag) {
    if (url.pathname !== "/") return notFound();
    const term = (url.searchParams.get("q") || "").slice(0, 200);
    if (/<\s*(iframe|img|svg|script)\b[^>]*(javascript:|onerror\s*=|onload\s*=|>\s*alert\s*\()/i.test(term)) return win(flag, "In a real site your script would run now. Here it is only detected.");
    return page("Search", `<h1>Search</h1><form method="get" action="/"><input name="q" maxlength="200" value="${esc(term)}"><button type="submit">Search</button></form>${term ? `<p>Nothing found for: ${esc(term)}</p>` : ""}`);
  },
  async ftp(request, url, flag) {
    if (url.pathname === "/") return page("Shop", `<h1>About us</h1><p>A small shop. <a href="/ftp/legal.md">Terms of use</a></p>`);
    if (url.pathname === "/ftp" || url.pathname === "/ftp/") return files(["legal.md", "acquisitions.md"]);
    if (url.pathname === "/ftp/legal.md") return page("Terms", "<h1>Terms of use</h1><p>Be nice.</p>");
    if (url.pathname === "/ftp/acquisitions.md") return win(flag, "CONFIDENTIAL: planned acquisitions. This document should never be public.");
    return notFound();
  },
  async zero(request, url, flag) {
    if (url.pathname === "/") return page("Shop", `<h1>Tell us what you think</h1><p><a href="/feedback">Leave feedback</a></p>`);
    if (url.pathname !== "/feedback") return notFound();
    if (request.method !== "POST") return feedback();
    const rating = (await posted(request)).get("rating");
    if (rating === "0") return win(flag, "The server accepted a rating that the form does not offer.");
    return feedback("<p>Thank you!</p>");
  },
  async errors(request, url, flag) {
    if (url.pathname === "/") return page("Shop", `<h1>Shop API</h1><p>Product list: <a href="/rest/products">/rest/products</a></p>`);
    if (url.pathname === "/rest/products") return page("Products", "<pre>[{\"id\":1,\"name\":\"Lock pick set\"},{\"id\":2,\"name\":\"USB data blocker\"}]</pre>");
    if (!url.pathname.startsWith("/rest/")) return notFound();
    return page("Error", `<h1>500 Error: Unexpected path</h1><pre>at Router.handle (/srv/shop/routes/angular.js:38)\nat next (/srv/shop/node_modules/express/lib/router/index.js:280)\nNODE_ENV=development\nDEBUG_TOKEN=${esc(flag)}</pre>`, 500);
  },
  async component(request, url, flag) {
    if (url.pathname === "/") return page("Shop", `<h1>Downloads</h1><p><a href="/ftp/">/ftp/</a></p>`);
    if (url.pathname === "/ftp" || url.pathname === "/ftp/") return files(["legal.md", "package.json.bak"]);
    if (url.pathname === "/ftp/legal.md") return page("Terms", "<h1>Terms of use</h1><p>Be nice.</p>");
    // проверка расширения смотрит на конец адреса, а «нулевой байт» обрезает имя файла
    if (url.pathname === "/ftp/package.json.bak%2500.md") return win(flag, `<code>"dependencies": { "sanitize-html": "1.4.2", "express-jwt": "0.1.3" }</code><br>Old libraries with known flaws.`);
    if (url.pathname === "/ftp/package.json.bak") return page("Forbidden", "<h1>403</h1><p class=\"err\">Only .md and .pdf files are allowed!</p>", 403);
    return notFound();
  },
  async crypto(request, url, flag) {
    if (url.pathname === "/") return page("Shop", `<h1>Debug: last admin token</h1><pre>${btoa(JSON.stringify({ email: ADMIN, password: WEAK_HASH }))}</pre><p><a href="/login">Sign in</a></p>`);
    if (url.pathname !== "/login") return notFound();
    if (request.method !== "POST") return signIn();
    const data = await posted(request);
    return data.get("email") === ADMIN && data.get("password") === "admin123" ? win(flag, "An unsalted MD5 hash is cracked in seconds.") : signIn('<p class="err">Invalid email or password</p>');
  },
  // ---------- Blue team ----------
  async soc(request, url, flag) {
    if (url.pathname === "/") return page("Alerts", `<h1>SOC alert queue</h1><p>Office network: 10.0.0.0/24. Working hours: 09:00–18:00.</p><ol>${ALERTS.map(([title], i) => `<li><a href="/alert/${i + 1}">${title}</a></li>`).join("")}</ol><h2>Triage</h2><form method="post" action="/triage"><p>Which alerts are real incidents?</p>${ALERTS.map((_, i) => `<label style="display:inline"><input style="display:inline;width:auto" type="checkbox" name="a" value="${i + 1}"> ${i + 1}</label> `).join("")}<label>Attacker IP<input name="ip" maxlength="40" required></label><button type="submit">Submit</button></form>`);
    const n = /^\/alert\/([1-5])$/.exec(url.pathname)?.[1];
    if (n) return page("Alert", `<h1>${ALERTS[n - 1][0]}</h1><pre>${ALERTS[n - 1][1]}</pre><p><a href="/">Back to the queue</a></p>`);
    if (url.pathname !== "/triage" || request.method !== "POST") return notFound();
    const data = await posted(request);
    return data.getAll("a").sort().join() === "2,4" && (data.get("ip") || "").trim() === "203.0.113.45"
      ? win(flag, "Correct triage: a brute force that succeeded and the account it created.")
      : page("Triage", '<h1>Not quite</h1><p class="err">Read every alert again: who did it, from where and at what time.</p><p><a href="/">Back</a></p>');
  },
  async siem(request, url, flag) {
    if (url.pathname === "/") {
      const term = (url.searchParams.get("q") || "").slice(0, 100);
      const found = LOGS.filter((l) => l.toLowerCase().includes(term.toLowerCase()));
      return page("SIEM", `<h1>Log search</h1><form method="get" action="/"><input name="q" maxlength="100" value="${esc(term)}" placeholder="Accepted, Failed, an IP address..."><button type="submit">Search</button></form><p>${found.length} of ${LOGS.length} events</p><pre>${esc(found.join("\n"))}</pre><h2>Report</h2><form method="post" action="/report"><label>Attacker IP<input name="ip" maxlength="40" required></label><label>Name of the stolen file<input name="file" maxlength="80" required></label><button type="submit">Send report</button></form>`);
    }
    if (url.pathname !== "/report" || request.method !== "POST") return notFound();
    const data = await posted(request);
    return (data.get("ip") || "").trim() === "198.51.100.23" && /(^|\/)customers\.sql$/i.test((data.get("file") || "").trim())
      ? win(flag, "Correct: the attacker guessed the password of deploy and copied the customer database.")
      : page("Report", '<h1>Not quite</h1><p class="err">Many addresses fail. Only one gets in: search for Accepted.</p><p><a href="/">Back</a></p>');
  },
  async mail(request, url, flag) {
    if (url.pathname === "/") return page("Inbox", `<h1>Inbox</h1><ul>${MAILS.map(([from, subject], i) => `<li><a href="/mail/${i + 1}">${subject}</a><br><small>${from}</small></li>`).join("")}</ul><h2>Report phishing</h2><form method="post" action="/report"><label>Message number<input name="id" maxlength="2" required></label><label>Attacker domain<input name="domain" maxlength="80" required></label><button type="submit">Report</button></form>`);
    const n = /^\/mail\/([1-4])$/.exec(url.pathname)?.[1];
    if (n) {
      const [, subject, headers, body] = MAILS[n - 1];
      return page("Message", `<h1>${n}. ${subject}</h1><p>${body}</p><h2>Headers</h2><pre>${esc(headers)}</pre><p><a href="/">Back to the inbox</a></p>`);
    }
    if (url.pathname !== "/report" || request.method !== "POST") return notFound();
    const data = await posted(request);
    return (data.get("id") || "").trim() === "3" && (data.get("domain") || "").trim().toLowerCase() === "cz-sh0p.help"
      ? win(flag, "Correct: a look-alike domain, failed SPF and a link that goes somewhere else.")
      : page("Report", '<h1>Not quite</h1><p class="err">Compare Return-Path, the SPF result and where each link really goes.</p><p><a href="/">Back</a></p>');
  },
  // веб-цель экзамена Red: её устройство берётся из сценария в базе
  async portal(request, url, flag, env) {
    const row = await env.DB.prepare("SELECT data FROM exams WHERE track = 'red'").first();
    const cfg = row && JSON.parse(row.data).web;
    return cfg ? portal(request, url, flag, cfg, page) : notFound();
  },
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const id = url.hostname.split(".")[0];
    // всё, что не похоже на лабораторию (например www), уходит дальше без изменений
    if (!/^[0-9a-f]{32}$/.test(id)) return fetch(request);
    const row = await env.DB.prepare("SELECT lab, flag, holder FROM lab_instances WHERE id = ?1 AND expires_at > ?2").bind(id, Math.floor(Date.now() / 1000)).first();
    if (!row || !Object.prototype.hasOwnProperty.call(LABS, row.lab)) return page("Expired", "<h1>This lab has expired</h1><p>Go back to the lesson and start a new one.</p>", 404);
    if (Number(request.headers.get("Content-Length") || 0) > 4000) return page("Too large", "<h1>Too large</h1>", 413);
    // ссылка одноразовая: первый открывший браузер получает метку, без неё лаборатория не открывается
    let mark = /(?:^|;\s*)__Host-lab=([^;]+)/.exec(request.headers.get("Cookie") || "")?.[1];
    const taken = () => page("Taken", "<h1>This link is already in use</h1><p>It was opened in another browser. Start your own lab from the lesson.</p>", 403);
    if (row.holder) return mark === row.holder ? LABS[row.lab](request, url, row.flag, env) : taken();
    mark = crypto.randomUUID();
    const claim = await env.DB.prepare("UPDATE lab_instances SET holder = ?2 WHERE id = ?1 AND holder IS NULL").bind(id, mark).run();
    if (!claim.meta.changes) return taken();
    const response = await LABS[row.lab](request, url, row.flag, env);
    response.headers.append("Set-Cookie", `__Host-lab=${mark}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=3600`);
    return response;
  },
};
