// Публичные страницы, собираемые из базы: главная, блог, статья, советы, портфолио, страницы-разделы.
// Вёрстка та же, что была в scripts/build.py; общий каркас (шапка, меню, подвал) берётся из shell.js.
import { esc, fmtDate, htmlResponse, layout, safeUrl, sanitize } from "./render.js";

const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;
const tagLabel = (t) => (t === "writeup" ? "разбор" : "статья");
const uzAttr = (v) => (v ? ` data-uz="${esc(v)}"` : ""); // main.js подставляет это при выборе узбекского

const headBlock = (key, h1, lead, cmd) => `    <section class="page-head">
      <div class="wrap">
        <h1><span class="cmd" aria-hidden="true">${esc(cmd)}</span><br><span data-i18n="${key}.title">${esc(h1)}</span></h1>
        <p data-i18n="${key}.lead">${esc(lead)}</p>
      </div>
    </section>`;

const postCard = (p) => `          <a class="post" href="/blog/${esc(p.slug)}" data-tag="${esc(p.tag)}">
            <span class="post-meta"><time datetime="${esc(p.post_date)}">${fmtDate(p.post_date)}</time> <span class="tag tag-${esc(p.tag)}" data-i18n="tag.${esc(p.tag)}">${tagLabel(p.tag)}</span></span>
            <span class="post-title">${esc(p.title)}</span>
            <span class="post-sum">${esc(p.summary)}</span>
          </a>`;

const listPosts = (env, limit = 200) =>
  env.DB.prepare(
    "SELECT slug, title, tag, summary, post_date FROM posts WHERE published = 1 ORDER BY post_date DESC, id DESC LIMIT ?1"
  ).bind(limit).all().then((r) => r.results);

export async function notFound(request, env) {
  const body = `    <section class="page-head">
      <div class="wrap">
        <h1><span class="cmd" aria-hidden="true">$ cat</span><br>404</h1>
        <p data-i18n="e404.lead">Такой страницы нет. Возможно, ссылка устарела.</p>
        <p><a class="btn primary" href="/" data-i18n="e404.home">На главную</a></p>
      </div>
    </section>`;
  return htmlResponse(layout(request, env, { title: "404 — CyberZen", desc: "Страница не найдена.", body, noindex: true }), 404, request);
}

export async function homePage({ request, env }) {
  const latest = (await listPosts(env, 3)).map(postCard).join("\n");
  const body = `    <section class="hero">
      <div class="wrap">
        <h1 data-i18n="home.title">Безопасность без лишней магии</h1>
        <p class="lead" data-i18n="home.lead">Учебные материалы, разборы задач и практические инструменты по кибербезопасности — на русском и узбекском.</p>
        <div class="btns">
          <a class="btn primary" href="/tools" data-i18n="home.cta.tools">Открыть инструменты</a>
          <a class="btn" href="/blog" data-i18n="home.cta.blog">Читать блог</a>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <h2 data-i18n="home.areas">Что здесь есть</h2>
        <div class="areas">
          <article class="area">
            <h3 data-i18n="home.a1.t">Блог и разборы</h3>
            <p data-i18n="home.a1.d">Статьи об уязвимостях и разборы задач TryHackMe и Hack The Box — шаг за шагом.</p>
            <a href="/blog" data-i18n="home.go">перейти</a>
          </article>
          <article class="area">
            <h3 data-i18n="home.a2.t">Инструменты</h3>
            <p data-i18n="home.a2.d">Проверка пароля, генератор паролей, расчёт хеша и проверка ссылки на фишинг — прямо в браузере.</p>
            <a href="/tools" data-i18n="home.go">перейти</a>
          </article>
          <article class="area">
            <h3 data-i18n="home.a3.t">Советы</h3>
            <p data-i18n="home.a3.d">Короткие правила безопасности для обычных пользователей: пароли, почта, телефон.</p>
            <a href="/news" data-i18n="home.go">перейти</a>
          </article>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <h2 data-i18n="home.latest">Последние материалы</h2>
        <div class="posts">
${latest}
        </div>
      </div>
    </section>`;
  return htmlResponse(layout(request, env, {
    title: "CyberZen — кибербезопасность",
    desc: "Учебные материалы, разборы задач и инструменты по кибербезопасности на русском и узбекском.",
    body, active: "home", canonical: "/",
  }), 200, request);
}

export async function blogPage({ request, env }) {
  const cards = (await listPosts(env)).map(postCard).join("\n");
  const body = `${headBlock("blog", "Блог и разборы", "Статьи об уязвимостях и разборы задач с TryHackMe и Hack The Box.", "$ ls posts/")}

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
    "SELECT slug, title, tag, summary, body, post_date FROM posts WHERE slug = ?1 AND published = 1"
  ).bind(slug).first();
  if (!p) return notFound(request, env);
  const body = `    <section class="page-head">
      <div class="wrap">
        <p class="crumbs"><a href="/blog" data-i18n="back.blog">← все статьи</a></p>
        <h1>${esc(p.title)}</h1>
        <p class="post-meta"><time datetime="${esc(p.post_date)}">${fmtDate(p.post_date)}</time> <span class="tag tag-${esc(p.tag)}" data-i18n="tag.${esc(p.tag)}">${tagLabel(p.tag)}</span></p>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <p class="notice only-uz" data-i18n="article.ruonly">Maqola hozircha faqat rus tilida.</p>
        <article class="prose">
${sanitize(p.body)}
        </article>
      </div>
    </section>`;
  return htmlResponse(layout(request, env, {
    title: `${p.title} — CyberZen`, desc: p.summary, body, active: "blog", canonical: `/blog/${p.slug}`,
  }), 200, request);
}

export async function newsPage({ request, env }) {
  const { results } = await env.DB.prepare(
    "SELECT title, body, title_uz, body_uz FROM tips WHERE published = 1 ORDER BY sort, id"
  ).all();
  const cards = results.map((t) => `          <article class="tip">
            <h3${uzAttr(t.title_uz)}>${esc(t.title)}</h3>
            <p${uzAttr(t.body_uz)}>${esc(t.body)}</p>
          </article>`).join("\n");
  const body = `${headBlock("news", "Новости и советы", "Простые правила безопасности для тех, кто не работает в IT.", "$ man safety")}

    <section class="section">
      <div class="wrap">
        <div class="tips">
${cards}
        </div>
        <p class="tool-note" data-i18n="news.later">Новостная лента появится позже: здесь будут разборы свежих утечек и уязвимостей.</p>
      </div>
    </section>`;
  return htmlResponse(layout(request, env, {
    title: "Советы — CyberZen", desc: "Простые правила цифровой безопасности для обычных пользователей.",
    body, active: "news", canonical: "/news",
  }), 200, request);
}

const DEFAULT_PORTFOLIO = { about: "", skills: [], projects: [] };

export async function loadPortfolio(env) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'portfolio'").first();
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

export async function portfolioPage({ request, env }) {
  const pf = await loadPortfolio(env);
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
  const body = `${headBlock("pf", "Портфолио и контакты", "Кто делает этот сайт, над чем работает и как связаться.", "$ whoami")}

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

    <section class="section" id="contact">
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
  return htmlResponse(layout(request, env, {
    title: "Портфолио — CyberZen", desc: "Шалбос: кибербезопасность и веб-разработка. Проекты и контакты.",
    body, active: "portfolio", canonical: "/portfolio", scripts: ["contact.js"],
  }), 200, request);
}

export async function customPage({ request, env, params }) {
  const slug = String(params.slug || "");
  if (!SLUG.test(slug)) return notFound(request, env);
  const p = await env.DB.prepare("SELECT slug, title, title_uz, body FROM pages WHERE slug = ?1 AND published = 1").bind(slug).first();
  if (!p) return notFound(request, env);
  const body = `    <section class="page-head">
      <div class="wrap">
        <h1><span${uzAttr(p.title_uz)}>${esc(p.title)}</span></h1>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <p class="notice only-uz" data-i18n="article.ruonly">Maqola hozircha faqat rus tilida.</p>
        <article class="prose">
${sanitize(p.body)}
        </article>
      </div>
    </section>`;
  return htmlResponse(layout(request, env, {
    title: `${p.title} — CyberZen`, desc: p.title, body, canonical: `/p/${p.slug}`,
  }), 200, request);
}

// Обёртка для публичных страниц: разрешены только GET и HEAD.
export const get = (handler) => (ctx) =>
  ctx.request.method === "GET" || ctx.request.method === "HEAD"
    ? handler(ctx)
    : new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
