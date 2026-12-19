// Уведомления в виде терминала: колокольчик в шапке и блок на странице аккаунта.
(() => {
  const box = document.getElementById("sub-term");
  const bell = document.querySelector(".bell-li");
  if (!box && !bell) return;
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
  const line = (out, text, cls) => {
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

  const load = () => fetch("/api/subscription").then((r) => r.json());
  const log = (out, events) => {
    if (!events.length) line(out, T.empty);
    for (const e of events) line(out, `${time(e.at)}  ${MARK[e.kind]} ${text(e)}`, `sub-${e.kind}`);
  };

  if (box) load().then((d) => {
    if (!d.ok) return;
    const out = box.querySelector(".sub-out");
    line(out, "$ cyberzen --status", "sub-cmd");
    const plan = line(out, `plan   ${d.admin ? T.admin : d.until ? `${T.pro} ${day(d.until)}` : T.free}`, d.admin || d.until ? "sub-pro" : "");
    if (!d.admin) {
      const a = document.createElement("a");
      a.href = "/obuna";
      a.textContent = `> ${T.get}`;
      plan.after(a);
    }
    line(out, "$ tail notifications.log", "sub-cmd");
    log(out, d.events);
    box.hidden = false;
  }).catch(() => { /* блок просто не показывается */ });

  if (!bell) return;
  const button = bell.querySelector("#bell-btn");
  const panel = bell.querySelector("#bell-panel");
  const dot = bell.querySelector(".bell-dot");
  let latest = 0;
  const seen = () => { try { return Number(localStorage.getItem("cz_seen")) || 0; } catch (_) { return 0; } };
  let done = 0;
  const open = (yes) => {
    // закрытие: окно дрожит и гаснет (класс out), потом прячется
    panel.classList.toggle("out", !yes && (panel.classList.contains("on") || panel.classList.contains("out")));
    panel.classList.toggle("on", yes);
    clearTimeout(done);
    done = setTimeout(() => panel.classList.remove("out"), 600);
    button.setAttribute("aria-expanded", String(yes));
    if (!yes) return;
    // открыли — всё прочитано
    dot.hidden = true;
    try { localStorage.setItem("cz_seen", String(latest)); } catch (_) { /* без хранилища точка вернётся */ }
  };
  let asked = false;
  // кнопка появляется только у вошедшего (это делает auth.js), тогда и спрашиваем сервер
  const start = () => {
    if (bell.hidden || asked) return;
    asked = true;
    load().then((d) => {
      if (!d.ok) return;
      log(panel.querySelector(".sub-out"), d.events);
      latest = d.events[0]?.at || 0;
      dot.hidden = latest <= seen();
    }).catch(() => { asked = false; });
  };
  new MutationObserver(start).observe(bell, { attributes: true, attributeFilter: ["hidden"] });
  start();
  // мышью окно открывается наведением, поэтому щелчок его не закрывает; палец и клавиатура переключают
  button.addEventListener("click", (e) => open((e.detail > 0 && matchMedia("(hover: hover)").matches) || !panel.classList.contains("on")));
  // мышь ушла — окно закрывается; небольшая пауза, чтобы успеть перейти с колокольчика на окно
  let timer = 0;
  bell.addEventListener("pointerenter", (e) => {
    clearTimeout(timer);
    if (e.pointerType === "mouse") open(true);
  });
  bell.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") timer = setTimeout(() => open(false), 400); });
  document.addEventListener("click", (e) => { if (!bell.contains(e.target)) open(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") open(false); });
})();
