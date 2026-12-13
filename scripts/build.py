"""Сборка статического сайта CyberZen.

Запуск из корня проекта:  python -I scripts/build.py

Собирает статичные страницы (инструменты, вход, регистрация, аккаунт, 2FA, админка, 404),
общий каркас functions/_lib/shell.js и robots.txt. Каркас использует сервер, чтобы собирать
страницы из базы: главная, блог, статьи, советы, портфолио и страницы-разделы (functions/*).
Контент правится в админ-панели, а не в этом файле.
"""
import html
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"  # только это отдаётся в интернет: docs, scripts, migrations и прочее сюда не попадает
SITE_URL = "https://cyberzen.uz/"
SITE_NAME = "CyberZen"

# Политика безопасности контента (CSP). Те же правила повторены в _headers.
CSP = (
    "default-src 'self'; script-src 'self'; "
    "style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; "
    "img-src 'self' data:; connect-src 'self'; object-src 'none'; "
    "base-uri 'self'; form-action 'self'"
)

NAV = [
    ("/", "home", "главная"),
    ("/blog", "blog", "блог"),
    ("/tools", "tools", "инструменты"),
    ("/news", "news", "советы"),
    ("/portfolio", "portfolio", "портфолио"),
]


def esc(s):
    return html.escape(s, quote=True)


def fmt_date(iso):
    y, m, d = iso.split("-")
    return f"{d}.{m}.{y}"


def page(*, title, desc, body, active, scripts=(), canonical, noindex=False, shell=False, root="/"):
    """Страница целиком. В режиме shell=True вместо данных ставятся метки {{...}} для сервера."""
    items = []
    for href, key, label in NAV:
        cur = f"{{{{CUR_{key}}}}}" if shell else (' aria-current="page"' if key == active else "")
        items.append(f'          <li><a href="{href}"{cur} data-i18n="nav.{key}">{label}</a></li>')
    nav = "\n".join(items)
    # блок входа в меню: до проверки сессии видны «Войти» и «Регистрация», после — «Аккаунт» и «Выйти»
    nav += """
          <li class="auth-li" data-auth="out"><a href="/login" data-i18n="auth.login">Войти</a></li>
          <li class="auth-li" data-auth="out"><a class="btn primary small" href="/signup" data-i18n="auth.signup">Регистрация</a></li>
          <li class="auth-li" data-auth="in" hidden><a href="/account" data-i18n="auth.account">Аккаунт</a></li>
          <li class="auth-li" data-auth="in" hidden><button class="btn small" type="button" id="logout-btn" data-i18n="auth.logout">Выйти</button></li>"""
    names = ("main.js", "auth.js", *scripts)
    script_tags = "\n".join(f'  <script src="/assets/js/{s}" defer></script>' for s in names)
    if shell:
        script_tags += "\n{{SCRIPTS}}"
    robots = "{{ROBOTS}}" if shell else ('  <meta name="robots" content="noindex">\n' if noindex else "")
    canon = "{{CANON}}" if shell else f"{SITE_URL}{canonical}"
    return f"""<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="{esc(CSP)}">
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <meta name="theme-color" content="#0D1117">
{robots}  <title>{title if shell else esc(title)}</title>
  <meta name="description" content="{desc if shell else esc(desc)}">
  <link rel="canonical" href="{canon}">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500;700;800&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/assets/css/main.css">
{script_tags}
</head>
<body>
  <a class="skip" href="#main" data-i18n="skip">Перейти к содержимому</a>

  <header class="site-header">
    <div class="wrap">
      <a class="logo" href="/">{SITE_NAME}<span class="caret" aria-hidden="true">_</span></a>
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


def build_shell():
    """Каркас для сервера: тот же HTML с метками {{TITLE}}, {{DESC}}, {{CANON}}, {{BODY}}, {{SCRIPTS}}, {{ROBOTS}}, {{CUR_*}}."""
    html_ = page(title="{{TITLE}}", desc="{{DESC}}", body="{{BODY}}", active="", canonical="", shell=True)
    return ("// Сгенерировано scripts/build.py. Не править вручную: правь шаблон в build.py и пересобери.\n"
            f"export const SHELL = {json.dumps(html_, ensure_ascii=False)};\n")


def head_block(key, h1, lead, cmd):
    return f"""    <section class="page-head">
      <div class="wrap">
        <h1><span class="cmd" aria-hidden="true">{cmd}</span><br><span data-i18n="{key}.title">{h1}</span></h1>
        <p data-i18n="{key}.lead">{lead}</p>
      </div>
    </section>"""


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
    return page(title=f"Инструменты — {SITE_NAME}",
                desc="Проверка пароля, генератор паролей, хеш SHA-256 и MD5, проверка ссылки на фишинг — всё в браузере.",
                body=body, active="tools", scripts=("tools.js",), canonical="tools")


# ---------- вход и регистрация ----------
def form_page(key, h1, lead, cmd, form_html, canonical, title, scripts=()):
    body = head_block(key, h1, lead, cmd) + f"""
    <section class="section">
      <div class="wrap">
{form_html}
      </div>
    </section>"""
    return page(title=f"{title} — {SITE_NAME}", desc=lead, body=body, active="", canonical=canonical, noindex=True, scripts=scripts)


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
        <p class="tool-note"><a href="/forgot" data-i18n="au.forgot.link">Забыли пароль?</a></p>
        <p class="tool-note"><span data-i18n="au.noacc">Нет аккаунта?</span> <a href="/signup" data-i18n="auth.signup">Регистрация</a></p>"""
    return form_page("au.login", "Вход", "Войди в свой аккаунт.", "$ ssh", form, "login", "Вход")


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
        <p class="tool-note"><span data-i18n="au.has">Уже есть аккаунт?</span> <a href="/login" data-i18n="auth.login">Войти</a></p>"""
    return form_page("au.signup", "Регистрация", "Мы отправим на почту ссылку для подтверждения.", "$ useradd", form, "signup", "Регистрация")


def build_forgot():
    form = """        <form id="forgot-form" class="form" novalidate>
          <label for="a-email" data-i18n="au.email">Почта</label>
          <input id="a-email" name="email" type="email" maxlength="254" autocomplete="username" required>
          <button class="btn primary" type="submit" data-i18n="au.forgot.btn">Прислать ссылку</button>
          <p class="result" id="a-status" role="status"></p>
        </form>
        <p class="tool-note"><a href="/login" data-i18n="auth.login">Войти</a></p>"""
    return form_page("au.forgot", "Восстановление пароля", "Пришлём на почту ссылку, по которой можно задать новый пароль.", "$ passwd", form, "forgot", "Восстановление пароля")


def build_reset():
    form = """        <form id="reset-form" class="form" novalidate>
          <label for="a-pw" data-i18n="au.reset.new">Новый пароль</label>
          <input id="a-pw" name="password" type="password" maxlength="128" minlength="12" autocomplete="new-password" required aria-describedby="a-hint">
          <p class="tool-note" id="a-hint" data-i18n="au.pw.hint">Не короче 12 символов. Лучше парольная фраза из нескольких слов.</p>
          <button class="btn primary" type="submit" data-i18n="au.reset.btn">Сохранить пароль</button>
          <p class="result" id="a-status" role="status"></p>
        </form>
        <p><a class="btn" id="reset-go" href="/login" hidden data-i18n="au.v.go">Перейти ко входу</a></p>"""
    return form_page("au.reset", "Новый пароль", "Придумай новый пароль для аккаунта.", "$ passwd", form, "reset", "Новый пароль")


def build_verify():
    form = """        <p class="result" id="a-status" role="status" data-level="warn" data-i18n="au.v.wait">Проверяем ссылку…</p>
        <p><a class="btn primary" id="v-go" href="/login" hidden data-i18n="au.v.go">Перейти ко входу</a></p>"""
    return form_page("au.verify", "Подтверждение почты", "Одну секунду.", "$ verify", form, "verify", "Подтверждение почты")


def build_account():
    form = """        <div id="acc" hidden>
          <p><span data-i18n="au.a.as">Вы вошли как</span> <strong id="acc-email"></strong></p>
          <p class="tool-note" id="acc-role"></p>
          <p class="tool-note" id="acc-mfa"></p>
          <p><a class="btn primary" id="acc-mfa-link" href="/mfa" hidden data-i18n="au.a.mfa.go">Пройти второй шаг</a></p>
          <h2 data-i18n="au.chg.title">Сменить пароль</h2>
          <form id="change-form" class="form" novalidate>
            <label for="c-cur" data-i18n="au.chg.cur">Текущий пароль</label>
            <input id="c-cur" name="current" type="password" maxlength="128" autocomplete="current-password" required>
            <label for="c-new" data-i18n="au.reset.new">Новый пароль</label>
            <input id="c-new" name="password" type="password" maxlength="128" minlength="12" autocomplete="new-password" required>
            <p class="tool-note" data-i18n="au.chg.note">После смены все остальные входы закроются, а на почту придёт уведомление.</p>
            <button class="btn primary" type="submit" data-i18n="au.chg.btn">Сменить пароль</button>
          </form>
        </div>
        <p class="result" id="a-status" role="status" data-level="warn" data-i18n="au.v.wait">Проверяем ссылку…</p>"""
    return form_page("au.account", "Аккаунт", "Твой профиль на сайте.", "$ whoami", form, "account", "Аккаунт")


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
            <p><a class="btn primary" href="/account" data-i18n="au.mfa.done">Продолжить</a></p>
          </div>
        </div>

        <form id="mfa-verify-form" class="form" novalidate hidden>
          <p data-i18n="au.mfa.verify.intro">Введи 6-значный код из приложения или резервный код.</p>
          <label for="m-code2" data-i18n="au.mfa.verify.code">Код</label>
          <input id="m-code2" name="code" type="text" autocomplete="one-time-code" maxlength="32" required>
          <button class="btn primary" type="submit" data-i18n="au.mfa.verify.btn">Подтвердить</button>
        </form>"""
    return form_page("au.mfa", "Двухфакторная защита", "Для администратора пароля мало: нужен ещё код из приложения.", "$ 2fa", form, "mfa", "Двухфакторная защита")


def build_admin():
    ui = """        <p class="result" id="a-status" role="status" data-level="warn" data-i18n="au.v.wait">Проверяем доступ…</p>
        <div id="admin-app" hidden>
          <div class="filters" id="admin-tabs" role="tablist" aria-label="Разделы админ-панели"></div>
          <div id="admin-view"></div>
        </div>"""
    return form_page("au.admin", "Админ-панель", "Контент, сообщения, пользователи и журнал.", "$ sudo", ui, "admin", "Админ-панель", scripts=("admin.js",))


def build_404():
    body = """    <section class="page-head">
      <div class="wrap">
        <h1><span class="cmd" aria-hidden="true">$ cat</span><br>404</h1>
        <p data-i18n="e404.lead">Такой страницы нет. Возможно, ссылка устарела.</p>
        <p><a class="btn primary" href="/" data-i18n="e404.home">На главную</a></p>
      </div>
    </section>"""
    return page(title=f"404 — {SITE_NAME}", desc="Страница не найдена.", body=body, active="", canonical="404")


def main():
    out = {
        "tools.html": build_tools(),
        "404.html": build_404(),
        "login.html": build_login(),
        "signup.html": build_signup(),
        "verify.html": build_verify(),
        "account.html": build_account(),
        "mfa.html": build_mfa(),
        "forgot.html": build_forgot(),
        "reset.html": build_reset(),
        "admin.html": build_admin(),
        "functions/_lib/shell.js": build_shell(),
    }
    DIST.mkdir(exist_ok=True)
    for name, content in out.items():
        # shell.js нужен только функциям, в dist ему не место
        target = ROOT / name if name.startswith("functions/") else DIST / name
        target.write_text(content, encoding="utf-8", newline="\n")
    # статичные ресурсы: копия assets/ и _headers (старая копия заменяется целиком)
    if (DIST / "assets").exists():
        shutil.rmtree(DIST / "assets")
    shutil.copytree(ROOT / "assets", DIST / "assets")
    shutil.copyfile(ROOT / "_headers", DIST / "_headers")
    # sitemap.xml отдаёт сервер (functions/sitemap.xml.js): он знает про статьи и страницы из базы
    (DIST / "robots.txt").write_text(
        "User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /account\nDisallow: /login\nDisallow: /signup\nDisallow: /forgot\nDisallow: /reset\n"
        f"Disallow: /mfa\nDisallow: /verify\nDisallow: /api/\n\nSitemap: {SITE_URL}sitemap.xml\n",
        encoding="utf-8", newline="\n")
    print(f"built {len(out)} files + robots.txt")


if __name__ == "__main__":
    main()
