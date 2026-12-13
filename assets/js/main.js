// Общий скрипт сайта: переключатель языка RU/UZ и мобильное меню.
// Переводы: каждый элемент с data-i18n="ключ" получает текст из словаря ниже.
// Русский — язык по умолчанию (он же записан прямо в HTML).

const I18N = {
  ru: {
    "skip": "Перейти к содержимому",
    "menu": "меню",
    "nav.home": "главная",
    "nav.blog": "блог",
    "nav.tools": "инструменты",
    "nav.news": "советы",
    "nav.portfolio": "портфолио",
    "footer.note": "Тестирую только с разрешения.",
    "stub.soon": "Раздел появится на этапе",

    // Главная
    "home.title": "Безопасность без лишней магии",
    "home.lead": "Учебные материалы, разборы задач и практические инструменты по кибербезопасности — на русском и узбекском.",
    "home.cta.tools": "Открыть инструменты",
    "home.cta.blog": "Читать блог",
    "home.areas": "Что здесь есть",
    "home.a1.t": "Блог и разборы",
    "home.a1.d": "Статьи об уязвимостях и разборы задач TryHackMe и Hack The Box — шаг за шагом.",
    "home.a2.t": "Инструменты",
    "home.a2.d": "Проверка пароля, генератор паролей, расчёт хеша и проверка ссылки на фишинг — прямо в браузере.",
    "home.a3.t": "Советы",
    "home.a3.d": "Короткие правила безопасности для обычных пользователей: пароли, почта, телефон.",
    "home.go": "перейти",
    "home.latest": "Последние материалы",
    "home.latest.stub": "Первые статьи появятся на этапе 2.",

    // Блог
    "blog.title": "Блог и разборы",
    "blog.lead": "Статьи об уязвимостях и разборы задач с TryHackMe и Hack The Box.",
    // Инструменты
    "tools.title": "Инструменты",
    "tools.lead": "Мини-приложения на JavaScript. Всё считается в твоём браузере — данные никуда не отправляются.",
    // Советы
    "news.title": "Новости и советы",
    "news.lead": "Простые правила безопасности для тех, кто не работает в IT.",
    // Портфолио
    "pf.title": "Портфолио и контакты",
    "pf.lead": "Кто делает этот сайт, над чем работает и как связаться.",
  },

  uz: {
    "skip": "Asosiy qismga o‘tish",
    "menu": "menyu",
    "nav.home": "bosh sahifa",
    "nav.blog": "blog",
    "nav.tools": "vositalar",
    "nav.news": "maslahatlar",
    "nav.portfolio": "portfolio",
    "footer.note": "Faqat ruxsat bilan sinovdan o‘tkazaman.",
    "stub.soon": "Bo‘lim quyidagi bosqichda paydo bo‘ladi:",

    "home.title": "Ortiqcha sehrsiz xavfsizlik",
    "home.lead": "Kiberxavfsizlik bo‘yicha o‘quv materiallari, masalalar tahlili va amaliy vositalar — rus va o‘zbek tillarida.",
    "home.cta.tools": "Vositalarni ochish",
    "home.cta.blog": "Blogni o‘qish",
    "home.areas": "Bu yerda nimalar bor",
    "home.a1.t": "Blog va tahlillar",
    "home.a1.d": "Zaifliklar haqida maqolalar va TryHackMe hamda Hack The Box masalalarining bosqichma-bosqich tahlili.",
    "home.a2.t": "Vositalar",
    "home.a2.d": "Parol mustahkamligini tekshirish, parol generatori, xesh hisoblash va havolani fishingga tekshirish — to‘g‘ridan-to‘g‘ri brauzerda.",
    "home.a3.t": "Maslahatlar",
    "home.a3.d": "Oddiy foydalanuvchilar uchun qisqa xavfsizlik qoidalari: parollar, pochta, telefon.",
    "home.go": "o‘tish",
    "home.latest": "So‘nggi materiallar",
    "home.latest.stub": "Birinchi maqolalar 2-bosqichda paydo bo‘ladi.",

    "blog.title": "Blog va tahlillar",
    "blog.lead": "Zaifliklar haqida maqolalar va TryHackMe hamda Hack The Box masalalarining tahlili.",
    "tools.title": "Vositalar",
    "tools.lead": "JavaScript’dagi mini-ilovalar. Hammasi brauzeringizda hisoblanadi — ma’lumotlar hech qayerga yuborilmaydi.",
    "news.title": "Yangiliklar va maslahatlar",
    "news.lead": "IT sohasida ishlamaydiganlar uchun oddiy xavfsizlik qoidalari.",
    "pf.title": "Portfolio va kontaktlar",
    "pf.lead": "Bu saytni kim yaratmoqda, nima ustida ishlayapti va qanday bog‘lanish mumkin.",
  },
};

const LANG_KEY = "site-lang";

function applyLang(lang) {
  const dict = I18N[lang] || I18N.ru;
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const text = dict[el.dataset.i18n];
    if (text !== undefined) el.textContent = text;
  });
  document.querySelectorAll(".lang button").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
  });
  try { localStorage.setItem(LANG_KEY, lang); } catch (_) { /* приватный режим */ }
}

function initLang() {
  let saved = "ru";
  try { saved = localStorage.getItem(LANG_KEY) || "ru"; } catch (_) {}
  document.querySelectorAll(".lang button").forEach((b) => {
    b.addEventListener("click", () => applyLang(b.dataset.lang));
  });
  applyLang(saved);
}

function initMenu() {
  const btn = document.querySelector(".menu-btn");
  const nav = document.getElementById("nav");
  if (!btn || !nav) return;
  btn.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    btn.setAttribute("aria-expanded", String(open));
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && nav.classList.contains("open")) {
      nav.classList.remove("open");
      btn.setAttribute("aria-expanded", "false");
      btn.focus();
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initLang();
  initMenu();
  const y = document.getElementById("year");
  if (y) y.textContent = new Date().getFullYear();
});
