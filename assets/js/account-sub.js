// Аккаунт: тариф и уведомления в виде терминала.
(() => {
  const box = document.getElementById("sub-term");
  if (!box) return;
  const lang = /(?:^|;\s*)cz_lang=(en|ru|uz)\b/.exec(document.cookie)?.[1] || "en";
  const T = {
    ru: { free: "FREE — бесплатно: фундамент Blue team", pro: "PRO — действует до", admin: "ADMIN — открыто всё", get: "оформить подписку", empty: "пока пусто",
      signup: "Аккаунт создан", paid: "Подписка открыта", pending: "Перевод на проверке", declined: "Перевод не подтверждён", card: "карта", gift: "выдана владельцем", until: "до",
      m1: "1 мес.", m3: "3 мес.", m6: "6 мес.", y1: "12 мес." },
    uz: { free: "FREE — bepul: Blue team fundamenti", pro: "PRO — amal qiladi:", admin: "ADMIN — hammasi oçiq", get: "obuna oliş", empty: "hozirça boş",
      signup: "Akkaunt yaratildi", paid: "Obuna oçildi", pending: "Ötkazma tekşirilmoqda", declined: "Ötkazma tasdiqlanmadi", card: "karta", gift: "egasi bergan", until: "gaça",
      m1: "1 oy", m3: "3 oy", m6: "6 oy", y1: "12 oy" },
    en: { free: "FREE — Blue team foundation", pro: "PRO — active until", admin: "ADMIN — everything is open", get: "subscribe", empty: "nothing yet",
      signup: "Account created", paid: "Subscription opened", pending: "Transfer is being checked", declined: "Transfer not confirmed", card: "card", gift: "given by the owner", until: "until",
      m1: "1 mo", m3: "3 mo", m6: "6 mo", y1: "12 mo" },
  }[lang];
  const pad = (n) => String(n).padStart(2, "0");
  const day = (s) => { const d = new Date(s * 1000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const time = (s) => { const d = new Date(s * 1000); return `${day(s)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const out = box.querySelector(".sub-out");
  const line = (text, cls) => {
    const p = document.createElement("p");
    p.textContent = text;
    if (cls) p.className = cls;
    out.append(p);
    return p;
  };
  const MARK = { signup: "[+]", paid: "[$]", pending: "[?]", declined: "[!]" };
  const text = (e) => {
    if (e.kind === "paid") return `${T.paid}: ${T[e.plan] || e.plan}, ${e.how === "stars" ? "Stars" : T[e.how]}, ${lang === "uz" ? `${day(e.until)} ${T.until}` : `${T.until} ${day(e.until)}`}`;
    return e.kind === "signup" ? T.signup : `${T[e.kind]}: ${T[e.plan] || e.plan}`;
  };

  fetch("/api/subscription").then((r) => r.json()).then((d) => {
    if (!d.ok) return;
    line("$ cyberzen --status", "sub-cmd");
    const plan = line(`plan   ${d.admin ? T.admin : d.until ? `${T.pro} ${day(d.until)}` : T.free}`, d.admin || d.until ? "sub-pro" : "");
    if (!d.admin) {
      const a = document.createElement("a");
      a.href = "/obuna";
      a.textContent = `> ${T.get}`;
      plan.after(a);
    }
    line("$ tail notifications.log", "sub-cmd");
    if (!d.events.length) line(T.empty);
    for (const e of d.events) line(`${time(e.at)}  ${MARK[e.kind]} ${text(e)}`, `sub-${e.kind}`);
    box.hidden = false;
  }).catch(() => { /* блок просто не показывается */ });
})();
