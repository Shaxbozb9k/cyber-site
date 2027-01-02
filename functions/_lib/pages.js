// Публичные страницы, собираемые из базы: главная, блог, статья, советы, портфолио, страницы-разделы.
// Вёрстка та же, что была в scripts/build.py; общий каркас (шапка, меню, подвал) берётся из shell.js.
import { esc, fmtDate, htmlResponse, layout, safeUrl, sanitize, VISIBLE_POST } from "./render.js";
import { countPostView, postViews } from "./visits.js";
import { langOf, pick } from "./lang.js";
import { appStrip } from "./androidpage.js";

// Полоса на главной: ведёт на мини-игры. Сами игры пока только на узбекском, об этом сказано в описании.
const GAMES = {
  ru: ["Мини-игры", "«Hiyla bozori», четыре короткие игры: распознай фишинг, открой замок, прочитай шифр и останови опасный файл. Бесплатно и без входа, на узбекском языке.", "Играть →"],
  uz: ["Mini-öyinlar", "“Hiyla bozori”, tört qisqa öyin: fişingni top, qulfni oç, şifrni öqi va xavfli faylni töxtat. Bepul, akkauntga kirmasdan.", "Öynaş →"],
  en: ["Mini games", "“Hiyla bozori”, four short games: spot phishing, open the lock, read the cipher and stop the dangerous file. Free, no sign-in, in Uzbek.", "Play →"],
};
export function gamesStrip(lang) {
  const [title, lead, play] = GAMES[lang].map(esc);
  return `    <section class="section app-strip" data-noi18n>
      <div class="wrap">
        <div class="cy-panel"><div><h2 class="slash">${title}</h2><p class="cat-desc">${lead}</p></div><a class="btn primary" href="/game">${play}</a></div>
      </div>
    </section>`;
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;
const tagLabel = (t) => (t === "writeup" ? "разбор" : "статья");

const headBlock = (key, h1, lead) => `    <section class="page-head">
      <div class="wrap">
        <h1 data-i18n="${key}.title">${esc(h1)}</h1>
        <p data-i18n="${key}.lead">${esc(lead)}</p>
      </div>
    </section>`;

// Подсказка поисковикам, как называется сайт и где его логотип. Это данные, а не код: CSP их не блокирует.
const SITE_LD = `    <script type="application/ld+json">${JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": "https://cyberzen.uz/#org", name: "CyberZen", url: "https://cyberzen.uz/", logo: "https://cyberzen.uz/assets/favicon.svg" },
    { "@type": "WebSite", "@id": "https://cyberzen.uz/#site", name: "CyberZen", url: "https://cyberzen.uz/", inLanguage: ["ru", "en", "uz"], publisher: { "@id": "https://cyberzen.uz/#org" } },
  ],
})}</script>`;

const postCard = (lang) => (p) => `          <a class="post" href="/blog/${esc(p.slug)}" data-tag="${esc(p.tag)}">
            <span class="post-art" aria-hidden="true"></span>
            <span class="post-meta"><time datetime="${esc(p.post_date)}">${fmtDate(p.post_date)}</time> <span class="tag tag-${esc(p.tag)}" data-i18n="tag.${esc(p.tag)}">${tagLabel(p.tag)}</span></span>
            <span class="post-title">${esc(pick(p, "title", lang))}</span>
            <span class="post-sum">${esc(pick(p, "summary", lang))}</span>
          </a>`;

const listPosts = (env, limit = 200) =>
  env.DB.prepare(
    `SELECT * FROM posts WHERE ${VISIBLE_POST} ORDER BY post_date DESC, id DESC LIMIT ?1`
  ).bind(limit).all().then((r) => r.results);

export async function notFound(request, env) {
  const body = `    <section class="page-head e404">
      <div class="wrap">
        <h1>404</h1>
        <h2>Страница не найдена</h2>
        <p>Возможно, страница была удалена или вы ввели неправильный адрес.</p>
        <p><a class="btn outline" href="/">На главную →</a></p>
      </div>
    </section>`;
  return htmlResponse(layout(request, env, { title: "404 — CyberZen", desc: "Страница не найдена.", body, noindex: true }), 404, request);
}

const icon = (path) => `<svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;

// Карточки разделов на главной: [адрес, название, подпись, значок]
const HOME_CARDS = [
  ["/blog", "Cybersecurity", "Защита и безопасность в цифровом мире.", '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M12 8v6"/>'],
  ["/cyphern#subnet", "Networking", "Сети и сетевые технологии.", '<circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M12 7.5V12M5 16.5V12h14v4.5"/>'],
  ["/blog#tips", "Советы", "Простые правила безопасности.", '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 1 4 10.5c-.7.7-1 1.5-1 2.5H9c0-1-.3-1.8-1-2.5A6 6 0 0 1 12 3z"/>'],
  ["/cyphern#cipher", "Cryptography", "Шифры, хеши и алгоритмы.", '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>'],
  ["/cyphern", "Tools", "Полезные инструменты и утилиты.", '<path d="M14.5 6.5a4 4 0 0 0-5.3 5L3 17.7 6.3 21l6.2-6.2a4 4 0 0 0 5-5.3l-2.7 2.7-3-3z"/>'],
];

export async function homePage({ request, env }) {
  const latest = (await listPosts(env, 3)).map(postCard(langOf(request))).join("\n");
  const cards = HOME_CARDS.map(([href, t, d, i]) => `          <a class="h-card" href="${href}">
            <span class="cy-ico">${icon(i)}</span>
            <span class="h-card-t">${esc(t)}</span>
            <span class="h-card-d">${esc(d)}</span>
          </a>`).join("\n");
  const body = `${SITE_LD}
    <section class="hero">
      <div class="hero-grid">
        <div class="hero-text">
          <p class="kicker">КИБЕРБЕЗОПАСНОСТЬ<br><span>УЧИСЬ / ИССЛЕДУЙ / ЗАЩИЩАЙ</span></p>
          <h1 class="glitch">ПОРЯДОК <span class="hero-red">ВЫШЕ</span> ХАОСА</h1>
          <p class="lead" data-i18n="home.lead">Учебные материалы, разборы задач и практические инструменты по кибербезопасности.</p>
          <div class="btns">
            <a class="btn primary" href="/cyphern">Открыть CYPHERN →</a>
            <a class="btn" href="/blog">Читать блог</a>
          </div>
        </div>
        <div class="hero-term">
        <div class="term" id="term" role="group" aria-label="Терминал сайта">
          <div class="term-bar"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span>cyberzen ~ guest</span><span class="term-geo" aria-hidden="true">41.3111° N · 69.2401° E</span></div>
          <div class="term-body">
            <div class="term-out" id="term-out" role="log" aria-live="polite" aria-label="Вывод терминала"></div>
            <form class="term-line" id="term-form" autocomplete="off">
              <label class="sr-only" for="term-in">Команда</label>
              <span class="ps1" aria-hidden="true">$</span>
              <input class="term-in" id="term-in" type="text" maxlength="200" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="help">
            </form>
          </div>
        </div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <div class="sec-head"><h2 class="slash">Категории</h2><a href="/cyphern">Все разделы →</a></div>
        <div class="h-cards">
${cards}
        </div>
      </div>
    </section>

${appStrip(langOf(request))}

${gamesStrip(langOf(request))}

    <section class="section">
      <div class="wrap home-cols">
        <div class="cy-panel">
          <h2 class="slash">CYPHERN <span class="pill">18 инструментов</span></h2>
          <form id="quick-form" class="quick" autocomplete="off">
            <label class="sr-only" for="quick-in">Текст</label>
            <input id="quick-in" type="text" maxlength="200" spellcheck="false" autocomplete="off" placeholder="Введите текст…">
            <button class="btn primary" type="submit">Запустить →</button>
          </form>
          <ul class="quick-list">
            <li><a href="/cyphern#enc">Кодирование</a></li>
            <li><a href="/cyphern#cipher">Шифры</a></li>
            <li><a href="/cyphern#hash">Хеши</a></li>
            <li><a href="/cyphern#pwd">Проверка пароля</a></li>
            <li><a href="/cyphern#jwt">JWT и многое другое</a></li>
          </ul>
        </div>
        <div>
          <div class="sec-head"><h2 class="slash" data-i18n="home.latest">Последние материалы</h2><a href="/blog">Все статьи →</a></div>
          <div class="posts posts-3">
${latest}
          </div>
        </div>
      </div>
    </section>`;
  return htmlResponse(layout(request, env, {
    title: "CyberZen — кибербезопасность",
    desc: "Учебные материалы, разборы задач и инструменты по кибербезопасности.",
    body, active: "home", canonical: "/", scripts: ["home.js"],
  }), 200, request);
}

export async function blogPage({ request, env }) {
  const lang = langOf(request);
  const cards = (await listPosts(env)).map(postCard(lang)).join("\n");
  const { results: tipRows } = await env.DB.prepare("SELECT * FROM tips WHERE published = 1 ORDER BY sort, id").all();
  const tips = tipRows.map((t) => `          <article class="tip">
            <h3>${esc(pick(t, "title", lang))}</h3>
            <p>${esc(pick(t, "body", lang))}</p>
          </article>`).join("\n");
  const body = `${headBlock("blog", "Блог и разборы", "Статьи об уязвимостях и разборы задач с TryHackMe и Hack The Box.")}

    <section class="section">
      <div class="wrap">
        <div class="filters" role="group" aria-label="Фильтр">
          <button type="button" class="chip" data-filter="all" aria-pressed="true" data-i18n="blog.f.all">все</button>
          <button type="button" class="chip" data-filter="article" aria-pressed="false" data-i18n="blog.f.article">статьи</button>
          <button type="button" class="chip" data-filter="writeup" aria-pressed="false" data-i18n="blog.f.writeup">разборы</button>
        </div>
        <div class="posts" id="posts">
${cards}
        </div>
      </div>
    </section>

    <section class="section" id="tips">
      <div class="wrap">
        <h2>Короткие советы</h2>
        <p class="cat-desc">Простые правила безопасности для тех, кто не работает в IT.</p>
        <div class="tips">
${tips}
        </div>
      </div>
    </section>`;
  return htmlResponse(layout(request, env, {
    title: "Блог — CyberZen", desc: "Статьи по кибербезопасности и разборы учебных задач.",
    body, active: "blog", canonical: "/blog",
  }), 200, request);
}

export async function postPage({ request, env, params }) {
  const slug = String(params.slug || "");
  if (!SLUG.test(slug)) return notFound(request, env);
  const p = await env.DB.prepare(
    `SELECT * FROM posts WHERE slug = ?1 AND ${VISIBLE_POST}`
  ).bind(slug).first();
  if (!p) return notFound(request, env);
  // Прочтения: сначала засчитываем (функция сама ловит ошибки), потом показываем число вместе с этим читателем.
  // Ноль и ошибка базы: число не показываем.
  if (request.method === "GET") await countPostView(env, request, p.slug);
  const views = await postViews(env, p.slug);
  const lang = langOf(request);
  const title = pick(p, "title", lang);
  const viewsHtml = views ? ` <span class="post-views">Прочитали: ${views}</span>` : "";
  const body = `    <section class="page-head">
      <div class="wrap">
        <p class="crumbs"><a href="/blog" data-i18n="back.blog">← все статьи</a></p>
        <h1>${esc(title)}</h1>
        <p class="post-meta"><time datetime="${esc(p.post_date)}">${fmtDate(p.post_date)}</time> <span class="tag tag-${esc(p.tag)}" data-i18n="tag.${esc(p.tag)}">${tagLabel(p.tag)}</span>${viewsHtml}</p>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <article class="prose">
${sanitize(pick(p, "body", lang))}
        </article>
      </div>
    </section>`;
  return htmlResponse(layout(request, env, {
    title: `${title} — CyberZen`, desc: pick(p, "summary", lang), body, active: "blog", canonical: `/blog/${p.slug}`,
  }), 200, request);
}

const DEFAULT_PORTFOLIO = { about: "", skills: [], projects: [] };

export async function loadPortfolio(env, lang = "ru") {
  const get = (key) => env.DB.prepare("SELECT value FROM settings WHERE key = ?1").bind(key).first();
  const row = (lang !== "ru" && (await get(`portfolio_${lang}`))) || (await get("portfolio"));
  try {
    const v = JSON.parse(row ? row.value : "{}");
    return {
      about: typeof v.about === "string" ? v.about : "",
      skills: Array.isArray(v.skills) ? v.skills.filter((s) => typeof s === "string") : [],
      projects: Array.isArray(v.projects) ? v.projects.filter((p) => p && typeof p === "object") : [],
    };
  } catch {
    return DEFAULT_PORTFOLIO;
  }
}

const contactSection = `    <section class="section" id="contact">
      <div class="wrap">
        <h2 data-i18n="pf.contact">Связаться со мной</h2>
        <form id="contact-form" class="form" novalidate>
          <label for="c-name" data-i18n="cf.name">Имя</label>
          <input id="c-name" name="name" type="text" maxlength="80" autocomplete="name" required>

          <label for="c-email" data-i18n="cf.email">Почта для ответа</label>
          <input id="c-email" name="email" type="email" maxlength="120" autocomplete="email" required>

          <label for="c-msg" data-i18n="cf.msg">Сообщение</label>
          <textarea id="c-msg" name="message" rows="5" maxlength="2000" required></textarea>

          <div class="hp" aria-hidden="true">
            <label for="c-hp">Не заполняйте это поле</label>
            <input id="c-hp" name="website" type="text" tabindex="-1" autocomplete="off">
          </div>

          <button class="btn primary" type="submit" data-i18n="cf.send">Отправить</button>
          <p class="result" id="c-status" role="status"></p>
        </form>
        <p class="tool-note" data-i18n="cf.note">Сообщение сохраняется на сайте, владелец прочитает его в админ-панели.</p>
      </div>
    </section>`;

export async function contactPage({ request, env }) {
  const body = `    <section class="page-head">
      <div class="wrap">
        <h1>Контакты</h1>
        <p>Как связаться с автором сайта.</p>
      </div>
    </section>

${contactSection}`;
  return htmlResponse(layout(request, env, {
    title: "Контакты — CyberZen", desc: "Связаться с автором сайта CyberZen.",
    body, active: "contact", canonical: "/contact", scripts: ["contact.js"],
  }), 200, request);
}

// Страница портфолио временно отключена: /portfolio перенаправляется на /contact (functions/_middleware.js).
export async function portfolioPage({ request, env }) {
  const pf = await loadPortfolio(env, langOf(request));
  const skills = pf.skills.map((s) => `<li>${esc(s)}</li>`).join("");
  const projects = pf.projects.map((p) => {
    const url = safeUrl(p.url);
    const inner = `            <span class="post-meta"><span class="tag tag-article">${esc(p.label || "")}</span></span>
            <span class="post-title">${esc(p.title || "")}</span>
            <span class="post-sum">${esc(p.desc || "")}</span>`;
    return url
      ? `          <a class="post" href="${esc(url)}" rel="noopener noreferrer">\n${inner}\n          </a>`
      : `          <div class="post">\n${inner}\n          </div>`;
  }).join("\n");
  const body = `${headBlock("pf", "Портфолио и контакты", "Кто делает этот сайт, над чем работает и как связаться.")}

    <section class="section">
      <div class="wrap">
        <h2 data-i18n="pf.about">Обо мне</h2>
        <p class="prose-p">${esc(pf.about)}</p>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <h2 data-i18n="pf.skills">Навыки</h2>
        <ul class="chips">
          ${skills}
        </ul>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <h2 data-i18n="pf.projects">Проекты</h2>
        <div class="posts">
${projects}
        </div>
      </div>
    </section>

${contactSection}`;
  return htmlResponse(layout(request, env, {
    title: "Портфолио — CyberZen", desc: "Zenfino: кибербезопасность и веб-разработка. Проекты и контакты.",
    body, active: "portfolio", canonical: "/portfolio", scripts: ["contact.js"],
  }), 200, request);
}

export async function customPage({ request, env, params }) {
  const slug = String(params.slug || "");
  if (!SLUG.test(slug)) return notFound(request, env);
  const p = await env.DB.prepare("SELECT * FROM pages WHERE slug = ?1 AND published = 1").bind(slug).first();
  if (!p) return notFound(request, env);
  const lang = langOf(request);
  const title = pick(p, "title", lang);
  const body = `    <section class="page-head">
      <div class="wrap">
        <h1>${esc(title)}</h1>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <article class="prose">
${sanitize(pick(p, "body", lang))}
        </article>
      </div>
    </section>`;
  return htmlResponse(layout(request, env, {
    title: `${title} — CyberZen`, desc: title, body, canonical: `/p/${p.slug}`,
  }), 200, request);
}

// Обёртка для публичных страниц: разрешены только GET и HEAD.
export const get = (handler) => (ctx) =>
  ctx.request.method === "GET" || ctx.request.method === "HEAD"
    ? handler(ctx)
    : new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
