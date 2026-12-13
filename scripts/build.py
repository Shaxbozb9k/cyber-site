"""Сборка статического сайта CyberZen.

Запуск из корня проекта:  python -I scripts/build.py

Берёт статьи из content/blog/*.html, оборачивает их в общий шаблон
(шапка, меню, подвал, CSP) и пишет готовые страницы, sitemap.xml и robots.txt.
Готовые .html лежат в репозитории, поэтому сайт открывается без сборки.
"""
import html
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE_URL = "https://shaxbozb9k.github.io/cyber-site/"  # поменять на свой домен при запуске
SITE_NAME = "CyberZen"

# Политика безопасности контента (CSP). Те же правила повторены в _headers.
CSP = (
    "default-src 'self'; script-src 'self'; "
    "style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; "
    "img-src 'self' data:; connect-src 'self'; object-src 'none'; "
    "base-uri 'self'; form-action 'self'"
)

NAV = [
    ("index.html", "home", "главная"),
    ("blog.html", "blog", "блог"),
    ("tools.html", "tools", "инструменты"),
    ("news.html", "news", "советы"),
    ("portfolio.html", "portfolio", "портфолио"),
]


def esc(s):
    return html.escape(s, quote=True)


def fmt_date(iso):
    y, m, d = iso.split("-")
    return f"{d}.{m}.{y}"


def page(*, root, title, desc, body, active, scripts=(), canonical, noindex=False):
    items = []
    for href, key, label in NAV:
        cur = ' aria-current="page"' if key == active else ""
        items.append(f'          <li><a href="{root}{href}"{cur} data-i18n="nav.{key}">{label}</a></li>')
    nav = "\n".join(items)
    # блок входа в меню: до проверки сессии видны «Войти» и «Регистрация», после — «Аккаунт» и «Выйти»
    nav += f"""
          <li class="auth-li" data-auth="out"><a href="{root}login.html" data-i18n="auth.login">Войти</a></li>
          <li class="auth-li" data-auth="out"><a class="btn primary small" href="{root}signup.html" data-i18n="auth.signup">Регистрация</a></li>
          <li class="auth-li" data-auth="in" hidden><a href="{root}account.html" data-i18n="auth.account">Аккаунт</a></li>
          <li class="auth-li" data-auth="in" hidden><button class="btn small" type="button" id="logout-btn" data-i18n="auth.logout">Выйти</button></li>"""
    robots = '  <meta name="robots" content="noindex">\n' if noindex else ""
    script_tags = "\n".join(f'  <script src="{root}assets/js/{s}" defer></script>' for s in ("main.js", "auth.js", *scripts))
    return f"""<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="{esc(CSP)}">
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <meta name="theme-color" content="#0D1117">
{robots}  <title>{esc(title)}</title>
  <meta name="description" content="{esc(desc)}">
  <link rel="canonical" href="{SITE_URL}{canonical}">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500;700;800&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="{root}assets/css/main.css">
{script_tags}
</head>
<body>
  <a class="skip" href="#main" data-i18n="skip">Перейти к содержимому</a>

  <header class="site-header">
    <div class="wrap">
      <a class="logo" href="{root}index.html">{SITE_NAME}<span class="caret" aria-hidden="true">_</span></a>
      <button class="menu-btn" type="button" aria-expanded="false" aria-controls="nav" data-i18n="menu">меню</button>
      <nav class="nav" id="nav" aria-label="Основное меню">
        <ul>
{nav}
        </ul>
      </nav>
      <div class="lang" role="group" aria-label="Язык / Til">
        <button type="button" data-lang="ru" aria-pressed="true">RU</button>
        <button type="button" data-lang="uz" aria-pressed="false">UZ</button>
      </div>
    </div>
  </header>

  <main id="main">
{body}
  </main>

  <footer class="site-footer">
    <div class="wrap">
      <p>© <span id="year">2026</span> Шалбос</p>
      <p data-i18n="footer.note">Тестирую только с разрешения.</p>
    </div>
  </footer>
</body>
</html>
"""


def head_block(key, h1, lead, cmd):
    return f"""    <section class="page-head">
      <div class="wrap">
        <h1><span class="cmd" aria-hidden="true">{cmd}</span><br><span data-i18n="{key}.title">{h1}</span></h1>
        <p data-i18n="{key}.lead">{lead}</p>
      </div>
    </section>"""


# ---------- статьи ----------
def load_posts():
    posts = []
    for f in sorted((ROOT / "content" / "blog").glob("*.html")):
        raw = f.read_text(encoding="utf-8").replace("\r\n", "\n")
        meta_part, body = raw.split("\n---\n", 1)
        meta = dict(line.split(": ", 1) for line in meta_part.strip().splitlines())
        meta["slug"] = f.stem
        meta["body"] = body.strip()
        posts.append(meta)
    return sorted(posts, key=lambda p: (p["date"], p["slug"]), reverse=True)


def tag_label(tag):
    return "разбор" if tag == "writeup" else "статья"


def post_card(p, root):
    return f"""          <a class="post" href="{root}blog/{p['slug']}.html" data-tag="{p['tag']}">
            <span class="post-meta"><time datetime="{p['date']}">{fmt_date(p['date'])}</time> <span class="tag tag-{p['tag']}" data-i18n="tag.{p['tag']}">{tag_label(p['tag'])}</span></span>
            <span class="post-title">{esc(p['title'])}</span>
            <span class="post-sum">{esc(p['summary'])}</span>
          </a>"""


# ---------- страницы ----------
def build_index(posts):
    latest = "\n".join(post_card(p, "") for p in posts[:3])
    body = f"""    <section class="hero">
      <div class="wrap">
        <h1 data-i18n="home.title">Безопасность без лишней магии</h1>
        <p class="lead" data-i18n="home.lead">Учебные материалы, разборы задач и практические инструменты по кибербезопасности — на русском и узбекском.</p>
        <div class="btns">
          <a class="btn primary" href="tools.html" data-i18n="home.cta.tools">Открыть инструменты</a>
          <a class="btn" href="blog.html" data-i18n="home.cta.blog">Читать блог</a>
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
            <a href="blog.html" data-i18n="home.go">перейти</a>
          </article>
          <article class="area">
            <h3 data-i18n="home.a2.t">Инструменты</h3>
            <p data-i18n="home.a2.d">Проверка пароля, генератор паролей, расчёт хеша и проверка ссылки на фишинг — прямо в браузере.</p>
            <a href="tools.html" data-i18n="home.go">перейти</a>
          </article>
          <article class="area">
            <h3 data-i18n="home.a3.t">Советы</h3>
            <p data-i18n="home.a3.d">Короткие правила безопасности для обычных пользователей: пароли, почта, телефон.</p>
            <a href="news.html" data-i18n="home.go">перейти</a>
          </article>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <h2 data-i18n="home.latest">Последние материалы</h2>
        <div class="posts">
{latest}
        </div>
      </div>
    </section>"""
    return page(root="", title=f"{SITE_NAME} — кибербезопасность",
                desc="Учебные материалы, разборы задач и инструменты по кибербезопасности на русском и узбекском.",
                body=body, active="home", canonical="")


def build_blog(posts):
    cards = "\n".join(post_card(p, "") for p in posts)
    body = f"""{head_block('blog', 'Блог и разборы', 'Статьи об уязвимостях и разборы задач с TryHackMe и Hack The Box.', '$ ls posts/')}

    <section class="section">
      <div class="wrap">
        <div class="filters" role="group" aria-label="Фильтр">
          <button type="button" class="chip" data-filter="all" aria-pressed="true" data-i18n="blog.f.all">все</button>
          <button type="button" class="chip" data-filter="article" aria-pressed="false" data-i18n="blog.f.article">статьи</button>
          <button type="button" class="chip" data-filter="writeup" aria-pressed="false" data-i18n="blog.f.writeup">разборы</button>
        </div>
        <div class="posts" id="posts">
{cards}
        </div>
      </div>
    </section>"""
    return page(root="", title=f"Блог — {SITE_NAME}", desc="Статьи по кибербезопасности и разборы учебных задач.",
                body=body, active="blog", canonical="blog.html")


def build_post(p):
    body = f"""    <section class="page-head">
      <div class="wrap">
        <p class="crumbs"><a href="../blog.html" data-i18n="back.blog">← все статьи</a></p>
        <h1>{esc(p['title'])}</h1>
        <p class="post-meta"><time datetime="{p['date']}">{fmt_date(p['date'])}</time> <span class="tag tag-{p['tag']}" data-i18n="tag.{p['tag']}">{tag_label(p['tag'])}</span></p>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <p class="notice only-uz" data-i18n="article.ruonly">Maqola hozircha faqat rus tilida.</p>
        <article class="prose">
{p['body']}
        </article>
      </div>
    </section>"""
    return page(root="../", title=f"{p['title']} — {SITE_NAME}", desc=p["summary"], body=body,
                active="blog", canonical=f"blog/{p['slug']}.html")


def build_tools():
    body = f"""{head_block('tools', 'Инструменты', 'Мини-приложения на JavaScript. Всё считается в твоём браузере — данные никуда не отправляются.', '$ ls tools/')}

    <section class="section">
      <div class="wrap">
        <div class="tools">

          <article class="tool" id="tool-password">
            <h2 data-i18n="t1.title">Проверка пароля</h2>
            <p class="tool-note" data-i18n="t1.note">Введи пароль, чтобы оценить его стойкость. Лучше проверять похожий, а не настоящий.</p>
            <label for="pw-in" data-i18n="t1.label">Пароль</label>
            <input id="pw-in" type="password" autocomplete="off" spellcheck="false" maxlength="128">
            <label class="check"><input type="checkbox" id="pw-show"> <span data-i18n="t1.show">показать пароль</span></label>
            <div class="meter" aria-hidden="true"><div class="meter-bar" id="pw-bar" data-level="0"></div></div>
            <p class="result" id="pw-out" aria-live="polite"></p>
            <ul class="advice" id="pw-tips"></ul>
          </article>

          <article class="tool" id="tool-generator">
            <h2 data-i18n="t2.title">Генератор паролей</h2>
            <p class="tool-note" data-i18n="t2.note">Случайные пароли из защищённого генератора браузера.</p>
            <label for="gen-len"><span data-i18n="t2.len">Длина</span>: <output id="gen-len-out">16</output></label>
            <input id="gen-len" type="range" min="8" max="64" value="16">
            <div class="checks">
              <label class="check"><input type="checkbox" id="gen-lower" checked> <span data-i18n="t2.lower">строчные</span></label>
              <label class="check"><input type="checkbox" id="gen-upper" checked> <span data-i18n="t2.upper">заглавные</span></label>
              <label class="check"><input type="checkbox" id="gen-digits" checked> <span data-i18n="t2.digits">цифры</span></label>
              <label class="check"><input type="checkbox" id="gen-symbols" checked> <span data-i18n="t2.symbols">символы</span></label>
            </div>
            <div class="row">
              <input id="gen-out" type="text" readonly aria-label="Пароль">
              <button class="btn" type="button" id="gen-copy" data-i18n="t2.copy">Копировать</button>
            </div>
            <button class="btn primary" type="button" id="gen-btn" data-i18n="t2.gen">Сгенерировать</button>
            <p class="result" id="gen-status" aria-live="polite"></p>
          </article>

          <article class="tool" id="tool-hash">
            <h2 data-i18n="t3.title">Хеш: SHA-256 и MD5</h2>
            <p class="tool-note" data-i18n="t3.note">Хеш считается из текста, который ты введёшь. MD5 ненадёжен для защиты, используй его только для сверки файлов.</p>
            <label for="h-in" data-i18n="t3.label">Текст</label>
            <textarea id="h-in" rows="3" spellcheck="false"></textarea>
            <dl class="hashes">
              <dt>SHA-256</dt><dd><code id="h-sha"></code></dd>
              <dt>MD5</dt><dd><code id="h-md5"></code></dd>
            </dl>
          </article>

          <article class="tool" id="tool-phishing">
            <h2 data-i18n="t4.title">Проверка ссылки на фишинг</h2>
            <p class="tool-note" data-i18n="t4.note">Ссылка не открывается и никуда не отправляется: анализируется только её адрес.</p>
            <label for="ph-in" data-i18n="t4.label">Ссылка</label>
            <input id="ph-in" type="text" autocomplete="off" spellcheck="false" maxlength="2048" placeholder="https://example.com/login">
            <button class="btn primary" type="button" id="ph-btn" data-i18n="t4.btn">Проверить</button>
            <p class="result" id="ph-out" aria-live="polite"></p>
            <ul class="advice" id="ph-why"></ul>
            <p class="tool-note" data-i18n="t4.disclaimer">Это грубая оценка по признакам адреса, а не гарантия. Если сомневаешься, не открывай ссылку.</p>
          </article>

        </div>
      </div>
    </section>"""
    return page(root="", title=f"Инструменты — {SITE_NAME}",
                desc="Проверка пароля, генератор паролей, хеш SHA-256 и MD5, проверка ссылки на фишинг — всё в браузере.",
                body=body, active="tools", scripts=("tools.js",), canonical="tools.html")


TIPS = [
    ("n1", "Менеджер паролей", "Он создаёт и хранит уникальные длинные пароли. Запомнить нужно только один главный."),
    ("n2", "Двухфакторная защита", "Включи её в почте, банке и мессенджерах. Лучше приложение-аутентификатор, чем СМС."),
    ("n3", "Обновления", "Обновляй систему и приложения: большинство взломов используют уже известные дыры."),
    ("n4", "Никому не называй коды", "Код из СМС нужен только тебе. Банк и поддержка его не спрашивают."),
    ("n5", "Резервные копии", "Храни копию важных файлов отдельно от компьютера. Это спасает от вирусов-шифровальщиков."),
    ("n6", "Публичный Wi-Fi", "В кафе и аэропортах не заходи в банк и почту без необходимости. Включи VPN или используй мобильный интернет."),
]


def build_news():
    cards = "\n".join(
        f"""          <article class="tip">
            <h3 data-i18n="{k}.t">{esc(t)}</h3>
            <p data-i18n="{k}.d">{esc(d)}</p>
          </article>"""
        for k, t, d in TIPS
    )
    body = f"""{head_block('news', 'Новости и советы', 'Простые правила безопасности для тех, кто не работает в IT.', '$ man safety')}

    <section class="section">
      <div class="wrap">
        <div class="tips">
{cards}
        </div>
        <p class="tool-note" data-i18n="news.later">Новостная лента появится позже: здесь будут разборы свежих утечек и уязвимостей.</p>
      </div>
    </section>"""
    return page(root="", title=f"Советы — {SITE_NAME}", desc="Простые правила цифровой безопасности для обычных пользователей.",
                body=body, active="news", canonical="news.html")


def build_portfolio():
    body = f"""{head_block('pf', 'Портфолио и контакты', 'Кто делает этот сайт, над чем работает и как связаться.', '$ whoami')}

    <section class="section">
      <div class="wrap">
        <h2 data-i18n="pf.about">Обо мне</h2>
        <p class="prose-p">Меня зовут Шалбос. Я занимаюсь кибербезопасностью и веб-разработкой. Этот сайт — мой проект: здесь я собираю статьи, разборы задач и инструменты, которыми пользуюсь сам.</p>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <h2 data-i18n="pf.skills">Навыки</h2>
        <ul class="chips">
          <li>Безопасность веб-приложений</li><li>OWASP Top 10</li><li>HTML</li><li>CSS</li>
          <li>JavaScript</li><li>Git и GitHub</li><li>Cloudflare</li><li>TryHackMe</li><li>Hack The Box</li>
        </ul>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <h2 data-i18n="pf.projects">Проекты</h2>
        <div class="posts">
          <a class="post" href="https://github.com/Shaxbozb9k/cyber-site" rel="noopener">
            <span class="post-meta"><span class="tag tag-article">open source</span></span>
            <span class="post-title">CyberZen — этот сайт</span>
            <span class="post-sum">Двуязычный сайт по кибербезопасности: блог, инструменты, защита заголовками и политикой CSP. Код открыт на GitHub.</span>
          </a>
        </div>
      </div>
    </section>

    <section class="section" id="contact">
      <div class="wrap">
        <h2 data-i18n="pf.contact">Связаться со мной</h2>
        <form id="contact-form" class="form" novalidate data-to="you@example.com">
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
        <p class="tool-note" data-i18n="cf.note">Сообщение откроется в твоей почтовой программе. Ничего не сохраняется на сайте.</p>
      </div>
    </section>"""
    return page(root="", title=f"Портфолио — {SITE_NAME}", desc="Шалбос: кибербезопасность и веб-разработка. Проекты и контакты.",
                body=body, active="portfolio", scripts=("contact.js",), canonical="portfolio.html")


# ---------- вход и регистрация ----------
def form_page(key, h1, lead, cmd, form_html, canonical, title):
    body = head_block(key, h1, lead, cmd) + f"""
    <section class="section">
      <div class="wrap">
{form_html}
      </div>
    </section>"""
    return page(root="", title=f"{title} — {SITE_NAME}", desc=lead, body=body, active="", canonical=canonical, noindex=True)


def build_login():
    form = """        <form id="login-form" class="form" novalidate>
          <label for="a-email" data-i18n="au.email">Почта</label>
          <input id="a-email" name="email" type="email" maxlength="254" autocomplete="username" required>
          <label for="a-pw" data-i18n="au.password">Пароль</label>
          <input id="a-pw" name="password" type="password" maxlength="128" autocomplete="current-password" required>
          <button class="btn primary" type="submit" data-i18n="au.btn.login">Войти</button>
          <p class="result" id="a-status" role="status"></p>
          <button class="btn" type="button" id="resend-btn" hidden data-i18n="au.resend">Отправить письмо ещё раз</button>
        </form>
        <p class="tool-note"><span data-i18n="au.noacc">Нет аккаунта?</span> <a href="signup.html" data-i18n="auth.signup">Регистрация</a></p>"""
    return form_page("au.login", "Вход", "Войди в свой аккаунт.", "$ ssh", form, "login.html", "Вход")


def build_signup():
    form = """        <form id="signup-form" class="form" novalidate>
          <label for="a-email" data-i18n="au.email">Почта</label>
          <input id="a-email" name="email" type="email" maxlength="254" autocomplete="username" required>
          <label for="a-pw" data-i18n="au.password">Пароль</label>
          <input id="a-pw" name="password" type="password" maxlength="128" minlength="12" autocomplete="new-password" required aria-describedby="a-hint">
          <p class="tool-note" id="a-hint" data-i18n="au.pw.hint">Не короче 12 символов. Лучше парольная фраза из нескольких слов.</p>
          <button class="btn primary" type="submit" data-i18n="au.btn.signup">Создать аккаунт</button>
          <p class="result" id="a-status" role="status"></p>
        </form>
        <p class="tool-note"><span data-i18n="au.has">Уже есть аккаунт?</span> <a href="login.html" data-i18n="auth.login">Войти</a></p>"""
    return form_page("au.signup", "Регистрация", "Мы отправим на почту ссылку для подтверждения.", "$ useradd", form, "signup.html", "Регистрация")


def build_verify():
    form = """        <p class="result" id="a-status" role="status" data-level="warn" data-i18n="au.v.wait">Проверяем ссылку…</p>
        <p><a class="btn primary" id="v-go" href="login.html" hidden data-i18n="au.v.go">Перейти ко входу</a></p>"""
    return form_page("au.verify", "Подтверждение почты", "Одну секунду.", "$ verify", form, "verify.html", "Подтверждение почты")


def build_account():
    form = """        <div id="acc" hidden>
          <p><span data-i18n="au.a.as">Вы вошли как</span> <strong id="acc-email"></strong></p>
          <p class="tool-note" id="acc-role"></p>
          <p class="tool-note" id="acc-mfa"></p>
          <p><a class="btn primary" id="acc-mfa-link" href="mfa.html" hidden data-i18n="au.a.mfa.go">Пройти второй шаг</a></p>
        </div>
        <p class="result" id="a-status" role="status" data-level="warn" data-i18n="au.v.wait">Проверяем ссылку…</p>"""
    return form_page("au.account", "Аккаунт", "Твой профиль на сайте.", "$ whoami", form, "account.html", "Аккаунт")


def build_mfa():
    form = """        <p class="result" id="a-status" role="status"></p>

        <div id="mfa-enroll" hidden>
          <p data-i18n="au.mfa.intro">Установи приложение-аутентификатор (Google Authenticator, Aegis, Authy, 2FAS и подобные) и добавь в него этот сайт.</p>
          <p><button class="btn primary" type="button" id="mfa-start" data-i18n="au.mfa.start">Начать настройку</button></p>
          <div id="mfa-setup" hidden>
            <p data-i18n="au.mfa.secret">Ключ для приложения (добавь вручную, тип «по времени»):</p>
            <p><code id="mfa-secret"></code></p>
            <p><a class="btn" id="mfa-uri" href="#" data-i18n="au.mfa.open">Открыть в приложении</a></p>
            <form id="mfa-enable-form" class="form" novalidate>
              <label for="m-code1" data-i18n="au.mfa.code">Код из приложения (6 цифр)</label>
              <input id="m-code1" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required>
              <button class="btn primary" type="submit" data-i18n="au.mfa.enable">Включить защиту</button>
            </form>
          </div>
          <div id="mfa-codes-box" hidden>
            <h2 data-i18n="au.mfa.codes.title">Резервные коды</h2>
            <p class="result" data-level="warn" data-i18n="au.mfa.codes.warn">Сохрани эти 8 кодов в надёжном месте (менеджер паролей или бумага). Каждый подходит один раз и заменяет код из приложения, если потеряешь телефон. Больше они показаны не будут.</p>
            <pre class="map" id="mfa-codes"></pre>
            <p><a class="btn primary" href="account.html" data-i18n="au.mfa.done">Продолжить</a></p>
          </div>
        </div>

        <form id="mfa-verify-form" class="form" novalidate hidden>
          <p data-i18n="au.mfa.verify.intro">Введи 6-значный код из приложения или резервный код.</p>
          <label for="m-code2" data-i18n="au.mfa.verify.code">Код</label>
          <input id="m-code2" name="code" type="text" autocomplete="one-time-code" maxlength="32" required>
          <button class="btn primary" type="submit" data-i18n="au.mfa.verify.btn">Подтвердить</button>
        </form>"""
    return form_page("au.mfa", "Двухфакторная защита", "Для администратора пароля мало: нужен ещё код из приложения.", "$ 2fa", form, "mfa.html", "Двухфакторная защита")


def build_404():
    body = """    <section class="page-head">
      <div class="wrap">
        <h1><span class="cmd" aria-hidden="true">$ cat</span><br>404</h1>
        <p data-i18n="e404.lead">Такой страницы нет. Возможно, ссылка устарела.</p>
        <p><a class="btn primary" href="index.html" data-i18n="e404.home">На главную</a></p>
      </div>
    </section>"""
    return page(root="", title=f"404 — {SITE_NAME}", desc="Страница не найдена.", body=body, active="", canonical="404.html")


def main():
    posts = load_posts()
    out = {
        "index.html": build_index(posts),
        "blog.html": build_blog(posts),
        "tools.html": build_tools(),
        "news.html": build_news(),
        "portfolio.html": build_portfolio(),
        "404.html": build_404(),
        "login.html": build_login(),
        "signup.html": build_signup(),
        "verify.html": build_verify(),
        "account.html": build_account(),
        "mfa.html": build_mfa(),
    }
    (ROOT / "blog").mkdir(exist_ok=True)
    for p in posts:
        out[f"blog/{p['slug']}.html"] = build_post(p)
    for name, content in out.items():
        (ROOT / name).write_text(content, encoding="utf-8", newline="\n")

    today = date.today().isoformat()
    sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for n in out:
        if n in ("404.html", "login.html", "signup.html", "verify.html", "account.html", "mfa.html"):
            continue
        loc = SITE_URL + ("" if n == "index.html" else n)
        sm.append(f"  <url><loc>{loc}</loc><lastmod>{today}</lastmod></url>")
    sm.append("</urlset>")
    (ROOT / "sitemap.xml").write_text("\n".join(sm) + "\n", encoding="utf-8", newline="\n")
    (ROOT / "robots.txt").write_text(
        f"User-agent: *\nAllow: /\n\nSitemap: {SITE_URL}sitemap.xml\n", encoding="utf-8", newline="\n")
    print(f"built {len(out)} pages + sitemap.xml + robots.txt")


if __name__ == "__main__":
    main()
