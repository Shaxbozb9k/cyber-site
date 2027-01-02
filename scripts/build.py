"""Сборка статического сайта CyberZen.

Запуск из корня проекта:  python -I scripts/build.py

Собирает статичные страницы (инструменты, вход, регистрация, аккаунт, 2FA, админка, 404),
общий каркас functions/_lib/shell.js и robots.txt. Каркас использует сервер, чтобы собирать
страницы из базы: главная, блог, статьи, советы, портфолио и страницы-разделы (functions/*).
Контент правится в админ-панели, а не в этом файле.
"""
import hashlib
import html
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
def _asset_version():
    """Короткий отпечаток скриптов и стилей: меняется с любым их изменением, поэтому браузер не держит старые файлы."""
    h = hashlib.sha256()
    for f in sorted([*(ROOT / "assets" / "js").glob("*.js"), *(ROOT / "assets" / "css").glob("*.css")]):
        h.update(f.name.encode() + f.read_bytes())
    return h.hexdigest()[:10]


ASSET_V = _asset_version()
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
    ("/", "home", "Главная"),
    ("/cyphern", "decode", "CYPHERN"),
    ("/academy", "academy", "Academy"),
    ("/game", "game", "Игры"),
    ("/obuna", "sub", "Подписка"),
    ("/contact", "contact", "Контакты"),
]

SEARCH_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>'


LANG_BUTTONS = "".join(f'<button type="button" data-set-lang="{c}" lang="{c}" aria-pressed="false">{c.upper()}</button>' for c in ("en", "ru", "uz"))


def esc(s):
    return html.escape(s, quote=True)


def fmt_date(iso):
    y, m, d = iso.split("-")
    return f"{d}.{m}.{y}"


def page(*, title, desc, body, active, scripts=(), canonical, noindex=False, shell=False, root="/", body_class=""):
    """Страница целиком. В режиме shell=True вместо данных ставятся метки {{...}} для сервера."""
    items = []
    for href, key, label in NAV:
        cur = f"{{{{CUR_{key}}}}}" if shell else (' aria-current="page"' if key == active else "")
        items.append(f'          <li><a href="{href}"{cur}>{label}</a></li>')
    nav = "\n".join(items)
    # блок входа в меню: до проверки сессии видны «Войти» и «Регистрация», после — «Аккаунт» и «Выйти»
    nav += f"""
          <li class="auth-li search-li"><button class="search-btn" type="button" id="search-btn" aria-label="Поиск">{SEARCH_ICON}</button></li>
          <li class="auth-li bell-li" data-auth="in" data-noi18n hidden><button class="search-btn" type="button" id="bell-btn" aria-label="Notifications" aria-expanded="false"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/></svg><span class="bell-dot" hidden></span></button><div class="term bell-panel" id="bell-panel"><div class="term-bar">notifications.log</div><div class="term-body sub-out" aria-live="polite"></div></div></li>
          <li class="auth-li lang-li" data-noi18n><span class="lang" role="group" aria-label="Language">{LANG_BUTTONS}</span></li>
          <li class="auth-li" data-auth="out"><a href="/login" data-i18n="auth.login">Войти</a></li>
          <li class="auth-li" data-auth="out"><a class="btn primary small" href="/signup" data-i18n="auth.signup">Регистрация</a></li>
          <li class="auth-li" data-auth="in" hidden><a href="/account" data-i18n="auth.account">Аккаунт</a></li>
          <li class="auth-li" data-auth="in" hidden><button class="btn small" type="button" id="logout-btn" data-i18n="auth.logout">Выйти</button></li>"""
    names = ("main.js", "auth.js", "search.js", "account-sub.js", *scripts)
    script_tags = "\n".join(f'  <script src="/assets/js/{s}?v={ASSET_V}" defer></script>' for s in names)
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
  <meta name="theme-color" content="#000000">
  <link rel="icon" href="/favicon.ico" sizes="48x48">
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
  <link rel="icon" href="/assets/favicon-192.png" type="image/png" sizes="192x192">
  <script src="/assets/js/i18n-dict.js?v={ASSET_V}"></script>
  <script src="/assets/js/i18n.js?v={ASSET_V}"></script>
{robots}  <title>{title if shell else esc(title)}</title>
  <meta name="description" content="{desc if shell else esc(desc)}">
  <link rel="canonical" href="{canon}">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Russo+One&family=Onest:wght@400;500;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/assets/css/main.css?v={ASSET_V}">
{script_tags}
</head>
<body{(' class="' + body_class + '"') if body_class else ''}>
  <div class="loader" id="loader" aria-hidden="true"><div class="ld-box"><p class="ld-line">cyberzen:~$ <span class="ld-cmd">loading</span><span class="ld-dots"></span><i class="ld-caret"></i></p><div class="ld-bar"><b></b></div></div></div>
  <a class="skip" href="#main" data-i18n="skip">Перейти к содержимому</a>

  <header class="site-header">
    <div class="wrap">
      <a class="logo glitch" href="/">{SITE_NAME}<span class="caret" aria-hidden="true">_</span></a>
      <button class="menu-btn" type="button" aria-expanded="false" aria-controls="nav" aria-label="Меню"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M3 12h18"/><path d="M3 18h18"/></svg></button>
      <nav class="nav" id="nav" aria-label="Основное меню">
        <ul>
{nav}
        </ul>
      </nav>
    </div>
  </header>

  <main id="main">
{body}
  </main>

  <footer class="site-footer">
    <div class="wrap">
      <p>© <span id="year">2026</span> CyberZen.</p>
      <p data-i18n="footer.note">Тестирую только с разрешения.</p>
      <p class="foot-nav"><a href="/blog#tips">Советы</a> <a href="/contact">Контакты</a> <a href="/android">Приложение</a> <a href="/terms">Правила</a> <a href="/privacy">Cookies</a></p>
    </div>
  </footer>
</body>
</html>
"""


def build_shell():
    """Каркас для сервера: тот же HTML с метками {{TITLE}}, {{DESC}}, {{CANON}}, {{BODY}}, {{SCRIPTS}}, {{ROBOTS}}, {{CUR_*}}."""
    html_ = page(title="{{TITLE}}", desc="{{DESC}}", body="{{BODY}}", active="", canonical="", shell=True)
    return ("// Сгенерировано scripts/build.py. Не править вручную: правь шаблон в build.py и пересобери.\n"
            f"export const ASSET_V = {json.dumps(ASSET_V)};\nexport const SHELL = {json.dumps(html_, ensure_ascii=False)};\n")


def head_block(key, h1, lead, cmd=""):
    """Шапка страницы. Параметр cmd оставлен для совместимости со старыми вызовами и не выводится."""
    return f"""    <section class="page-head">
      <div class="wrap">
        <h1 data-i18n="{key}.title">{h1}</h1>
        <p data-i18n="{key}.lead">{lead}</p>
      </div>
    </section>"""


# ---------- декодер ----------
DC_CATS = [("all", "все"), ("str", "кодировки"), ("text", "текст"), ("num", "числа"), ("date", "дата"), ("color", "цвет"), ("cipher", "шифры"), ("hash", "хеши")]
DC_SAMPLES = [
    ("Привет, мир!", "обычный текст"),
    ("SGVsbG8h", "Base64"),
    ("%D0%9F%D1%80%D0%B8%D0%B2%D0%B5%D1%82", "URL"),
    ("xn--80ak6aa92e.com", "Punycode"),
    ("... --- ...", "Морзе"),
    ("РџСЂРёРІРµС‚", "кракозябры"),
    ("1700000000", "время"),
    ("#D7150B", "цвет"),
    ("Uryyb", "ROT13"),
]
DC_SIGNS = [
    ("Base64", "Буквы, цифры, знаки + и /. В конце часто стоят один или два знака =."),
    ("Base64 URL-safe", "Как Base64, но вместо + и / стоят - и _, а знаков = нет. Так записаны части JWT."),
    ("Base32", "Только заглавные A–Z и цифры 2–7, в конце часто много знаков =."),
    ("Base45", "Заглавные буквы, цифры, пробел и знаки $%*+-./:. Так записывают данные в QR-кодах."),
    ("Hex", "Пары знаков 0–9 и a–f, например 48 65 6c 6c 6f."),
    ("URL-кодирование", "Знак процента и две шестнадцатеричные цифры: %D0%9F."),
    ("HTML-сущности", "Знак &, имя или число и точка с запятой: &amp; &lt; &#39;."),
    ("Unicode-экранирование", "Обратная косая черта, буква u и четыре цифры: \\u041F."),
    ("Двоичная строка", "Группы по восемь нулей и единиц."),
    ("Морзе", "Только точки и тире, слова разделены косой чертой."),
    ("Punycode", "Домен начинается с xn--. Так записывают адреса с русскими буквами, и на этом строят фишинговые подделки."),
    ("Кракозябры", "Текст вроде «РџСЂРёРІРµС‚»: это UTF-8, прочитанный как Windows-1251. Схема «Кракозябры» подбирает правильный вариант."),
    ("Хеш", "Строка из hex-знаков фиксированной длины: 32 знака у MD5, 40 у SHA-1, 64 у SHA-256, 128 у SHA-512. Хеш нельзя расшифровать, здесь он только считается."),
]


# разделы CYPHERN: (ключ, название, описание, значок, [(режим, название)])
DC_SECTIONS = [
    # первый раздел — общий терминал на странице CYPHERN, карточки у него нет; остальные открываются карточками
    ("shell", "Терминал", "Все команды в одном окне.", "",
     [("ip", "Поиск по IP"), ("subnet", "Подсети"), ("ports", "Порты"), ("enc", "Кодирование"), ("dec", "Декодирование"),
      ("auto", "Авто-декодер"), ("conv", "Числа, даты, цвета"), ("base64", "Base64"), ("hash", "Хеши и HMAC"), ("sha256", "SHA-256"),
      ("cipher", "Шифры"), ("phish", "Фишинг"), ("jwt", "JWT"), ("pwd", "Пароль")]),
    ("files", "Файлы", "Метаданные фото, хеш и настоящий тип файла.",
     '<path d="M3 6h6l2 2h10v11H3z"/>',
     [("photo", "Метаданные фото"), ("filehash", "Хеш файла"), ("sha256file", "SHA-256 файла"), ("filetype", "Тип файла")]),
    ("mail", "Письма и сайты", "Разбор заголовков письма и HTTP-заголовков сайта.",
     '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 7l9 6 9-6"/>',
     [("mail", "Разбор письма"), ("headers", "Заголовки сайта")]),
    ("diff", "Сравнение", "Что изменилось между двумя текстами.",
     '<path d="M8 4v10M3 9h10M13 18h8"/>',
     [("diff", "Сравнение")]),
    ("json", "JSON", "Форматирование и проверка JSON.",
     '<path d="M6 3h8l5 5v13H6zM14 3v5h5M11 12l-2 2.500 2 2.500M14 12l2 2.500-2 2.500"/>',
     [("json", "JSON")]),
]

def icon(path):
    return f'<svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">{path}</svg>'


def build_decode():
    cards = "\n".join(
        f"""          <article class="cy-card">
            <span class="cy-ico">{icon(svg)}</span>
            <div class="cy-main">
              <h3><a href="#{tools[0][0]}">{name}</a></h3>
              <p>{desc}</p>
            </div>
            <span class="cy-go" aria-hidden="true">→</span>
          </article>""" for _, name, desc, svg, tools in DC_SECTIONS[1:])
    heads = "\n".join(
        f"""        <header class="ap-head" data-sec="{key}" hidden>
          <h2 class="ap-h1">{name}</h2>
          <p class="ap-lead">{desc}</p>
        </header>""" for key, name, desc, _, _ in DC_SECTIONS[1:])
    # кнопки терминала скрыты: там инструмент выбирают командой
    modes = "\n".join(f'          <button type="button" data-mode="{m}" data-group="shell">{label}</button>' for m, label in DC_SECTIONS[0][4])
    tabs = "\n".join(f'          <button class="ap-tab" type="button" data-mode="{m}" data-group="{key}" aria-pressed="false" hidden>{label}</button>'
                     for key, _, _, _, tools in DC_SECTIONS[1:] for m, label in tools)
    body = f"""    <section class="cy-head" id="cy-head">
      <div class="wrap">
        <p class="kicker">ИНСТРУМЕНТЫ CYBERZEN</p>
        <h1>CYPHERN</h1>
        <canvas class="cy-globe" id="cy-globe" aria-hidden="true"></canvas>
        <ul class="cy-feed" id="cy-feed"></ul>
      </div>
    </section>

    <div class="tm cy-shell" id="cy-tool">
      <div class="wrap">
        <div class="tm-modes" hidden>
{modes}
        </div>
        <div class="cyt">
          <div class="cyt-bar"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span id="cyt-title" data-noi18n>cyberzen ~ code</span></div>
          <div class="cyt-try" id="cyt-try">
            <p>Не знаешь команд? Нажми на пример, а потом замени его на своё.</p>
            <div>
              <button type="button" data-try="8.8.8.8"><span>Чей это IP-адрес</span><code data-noi18n>8.8.8.8</code></button>
              <button type="button" data-try="google.com"><span>Где находится сайт в сети</span><code data-noi18n>google.com</code></button>
              <button type="button" data-try="url http://paypa1.example.tk/login"><span>Опасна ли ссылка</span><code data-noi18n>url</code></button>
              <button type="button" data-try="base64 Salom"><span>Закодировать текст в Base64</span><code data-noi18n>base64</code></button>
              <button type="button" data-try="dec U2Fsb20="><span>Раскодировать Base64</span><code data-noi18n>dec</code></button>
              <button type="button" data-try="gen 16"><span>Придумать пароль</span><code data-noi18n>gen</code></button>
              <button type="button" data-try="help"><span>Все команды</span><code data-noi18n>help</code></button>
            </div>
          </div>
          <div class="cyt-screen" id="cyt-screen">
            <div class="dc-results cyt-log" id="d-results" role="log" aria-live="polite"></div>
            <form class="cyt-line" id="cyt-form" autocomplete="off">
              <span class="ps1" id="cyt-ps1" aria-hidden="true" data-noi18n>$</span>
              <label class="sr-only" for="d-in">Команда или текст</label>
              <textarea id="d-in" rows="1" maxlength="20000" spellcheck="false" autocomplete="off" autocapitalize="off" enterkeyhint="go"></textarea>
              <button class="btn small" type="submit" aria-label="Выполнить">⏎</button>
            </form>
          </div>
        </div>
      </div>
    </div>

    <section class="ap" id="cy-app" hidden>
      <div class="wrap">
        <p class="ap-back"><a href="/cyphern">← все инструменты</a></p>
{heads}
        <div class="ap-tabs" id="ap-tabs" role="group" aria-label="Инструмент">
{tabs}
        </div>
        <p class="ap-hint" id="ap-hint"></p>
        <div data-pane="files" hidden>
          <label class="ap-drop" id="ap-drop">
            <input class="sr-only" id="d-file" type="file">
            <b>Перетащи файл сюда</b>
            <span>или нажми, чтобы выбрать</span>
            <code id="ap-name" data-noi18n></code>
          </label>
          <label class="ap-field" id="ap-expect">Ожидаемый хеш (необязательно)
            <input id="ap-hash" type="text" spellcheck="false" autocomplete="off" maxlength="200">
          </label>
        </div>
        <div data-pane="mail" hidden>
          <label class="ap-field" data-for="mail">Заголовки письма
            <textarea id="ap-mail" rows="12" maxlength="100000" spellcheck="false"></textarea>
          </label>
          <label class="ap-field" data-for="headers">HTTP-заголовки сайта
            <textarea id="ap-headers" rows="12" maxlength="100000" spellcheck="false"></textarea>
          </label>
        </div>
        <div class="ap-two" data-pane="diff" hidden>
          <label class="ap-field">Старый текст
            <textarea id="ap-old" rows="12" maxlength="100000" spellcheck="false"></textarea>
          </label>
          <label class="ap-field">Новый текст
            <textarea id="ap-new" rows="12" maxlength="100000" spellcheck="false"></textarea>
          </label>
        </div>
        <div data-pane="json" hidden>
          <label class="ap-field">JSON
            <textarea id="ap-json" rows="14" maxlength="100000" spellcheck="false"></textarea>
          </label>
        </div>
        <div class="ap-actions">
          <button class="btn primary" type="button" id="ap-go">Проверить</button>
          <button class="btn" type="button" id="ap-clear">Очистить</button>
        </div>
        <p class="ap-status" id="ap-status" role="status"></p>
        <div class="ap-out" id="ap-out"></div>
      </div>
    </section>

    <section class="section" id="cy-cats">
      <div class="wrap">
        <h2 class="slash">Категории инструментов</h2>
        <div class="cy-grid">
{cards}
        </div>
      </div>
    </section>"""
    return page(title=f"CYPHERN: кодирование, шифры, хеши — {SITE_NAME}",
                desc="CYPHERN: кодирование и декодирование, авто-декодер цепочек, шифры, хеши и HMAC, проверка пароля, ссылки на фишинг, поиск по IP, разбор письма и заголовков сайта, метаданные фото, хеш и тип файла, JWT, сравнение, JSON, подсети и порты.",
                body=body, active="decode", scripts=("hashlib.js", "analyze.js", "tools-text.js", "tools-net.js", "tools-check.js", "tools-files.js", "decode.js", "land.js", "countries.js", "globe.js"), canonical="cyphern", body_class="page-term")


# ---------- вход и регистрация ----------
def form_page(key, h1, lead, cmd, form_html, canonical, title, scripts=()):
    body = head_block(key, h1, lead, cmd) + f"""
    <section class="section">
      <div class="wrap">
{form_html}
      </div>
    </section>"""
    return page(title=f"{title} — {SITE_NAME}", desc=lead, body=body, active="", canonical=canonical, noindex=True, scripts=scripts,
                body_class="page-auth" if key in ("au.login", "au.signup", "au.forgot") else "")


# ---------- правила и обработка данных ----------
TERMS_DATE = "1 января 2027"
TERMS = [
    ("Общие положения", "general", [
        "Эти правила описывают, как пользоваться сайтом cyberzen.uz (далее «сайт»): регистрацию, аккаунт и обработку данных. Владелец сайта: Zenfino.",
        "Ставя отметку в форме регистрации, вы подтверждаете, что вам уже есть 13 лет, что вы прочитали эти правила и принимаете их, включая раздел 4 об обработке данных.",
        "Блог, раздел CYPHERN и портфолио доступны без регистрации. Если вы не согласны с правилами, не регистрируйтесь.",
    ]),
    ("Регистрация и аккаунт", "account", [
        "Регистрация доступна пользователям от 13 лет.",
        "При регистрации нужно указывать достоверные имя и фамилию. Зарегистрироваться можно по почте и паролю или через Google и GitHub.",
        "Почта подтверждается по ссылке из письма. Пока почта не подтверждена, войти в аккаунт нельзя.",
        "Никнейм состоит из 3–24 знаков: латинских букв, цифр, точки, дефиса и подчёркивания. Его можно менять в разделе «Аккаунт», не чаще трёх раз в сутки. Нельзя занимать служебные имена, например admin или support.",
        "Никнейм видят другие пользователи. Не указывайте в нём настоящее имя, школу, адрес или телефон. Личных сообщений между пользователями нет. Приём заявок в друзья можно выключить, а любого пользователя заблокировать в приложении.",
        "Пароль должен быть не короче 12 символов. Вы отвечаете за его сохранность. Если подозреваете, что пароль стал известен другим, смените его в разделе «Аккаунт».",
        "Анкету и никнейм можно изменить в разделе «Аккаунт». Почта там не меняется.",
    ]),
    ("Правила использования", "use", [
        "Запрещено нарушать работу сайта: подбирать пароли, обходить ограничения числа попыток, перегружать сайт запросами, искать чужие аккаунты перебором.",
        "Инструменты раздела CYPHERN предназначены для обучения и защиты. Применять их можно только к своим данным или к данным, на работу с которыми у вас есть разрешение владельца.",
        "Нельзя отправлять через формы сайта спам, вредоносные файлы и ссылки, оскорбления.",
        "При нарушении правил владелец вправе ограничить или закрыть аккаунт.",
    ]),
    ("Персональные данные", "data", [
        "При регистрации сайт сохраняет: почту, имя, фамилию, никнейм и время, когда вы приняли правила. Отчество, дату рождения, страну и город сайт сохраняет, только если вы сами добавите их в «Аккаунте». При входе через Google или GitHub сайт получает от них подтверждённую почту и имя.",
        "Эти данные нужны, чтобы создать аккаунт, пускать вас на сайт, отправлять письма (подтверждение почты, сброс и смена пароля) и защищать сайт от злоупотреблений.",
        "Пароль не хранится в открытом виде: сайт сохраняет только его необратимый хеш.",
        "Для безопасности ведётся журнал событий: входы, ошибки входа, смена пароля, правка профиля. В журнал записывается IP-адрес.",
        "Для каждого действующего входа сайт хранит короткое название устройства или браузера и примерное место (страну и город по IP-адресу), чтобы вы могли узнать свои входы и закрыть чужие. Эти данные удаляются вместе со входом.",
        "Участие в рейтинге Академии добровольное и по умолчанию выключено. Если вы включили его в приложении CyberZen, другие вошедшие пользователи видят ваш никнейм и очки за решённые задания. Имя, почта и город в рейтинге не показываются. Выключить участие можно там же в любой момент: ваша строка сразу исчезнет из таблицы.",
        "В приложении CyberZen можно добавлять друзей и вызывать их на соревнование. Найти вас можно только по точному никнейму или в рейтинге. Друзьям и тем, кому вы отправили заявку, виден ваш никнейм, а очки видны, только если вы участвуете в рейтинге. Счёт вызова видят оба его участника, даже если они не участвуют в рейтинге. Сайт хранит список друзей, заявки, блокировки и вызовы, вместе с аккаунтом эти данные удаляются.",
        "Сайт использует только необходимый cookie сессии, чтобы вы оставались в аккаунте после входа, и cookie с выбранным языком. Рекламы и сторонних счётчиков на сайте нет. Шрифты загружаются с Google Fonts, поэтому при открытии страницы ваш браузер обращается к этому сервису.",
        "Команда поиска по IP в разделе CYPHERN отправляет введённый адрес или домен на сервер сайта, а тот спрашивает о нём DNS-сервисы Cloudflare и Team Cymru. Остальные инструменты работают в браузере.",
        "Данные не продаются и не передаются для рекламы. Технически их обрабатывают сервисы, на которых работает сайт: хостинг Cloudflare и почтовый сервис Resend, через который уходят письма.",
        "Свои данные вы видите и можете править в разделе «Аккаунт». Чтобы удалить аккаунт или получить копию своих данных, напишите через форму на странице «Контакты».",
    ]),
    ("Платная подписка", "subscription", [
        "Часть уроков Академии открывается по подписке на 1, 3, 6 или 12 месяцев (30, 90, 180 или 365 дней). Фундамент Blue team бесплатный.",
        "Оплата принимается в Telegram Stars через платёжного бота Академии или переводом на карту. Актуальные цены указаны на странице <a href=\"/obuna\">/obuna</a>.",
        "При переводе на карту вы отправляете заявку с фото квитанции. Квитанция пересылается владельцу в Telegram, на сайте само фото не хранится. Доступ открывается после проверки поступления, не автоматически. Сайт не запрашивает номер вашей карты целиком, срок её действия, CVV и коды из SMS.",
        "Подписка привязана к аккаунту сайта и не передаётся другому человеку. Повторная оплата прибавляет срок к оставшемуся. Автоматического продления нет.",
        "Оплата не возвращается. Если после оплаты доступ не открылся, напишите боту команду /paysupport: мы откроем доступ.",
        "Для учёта оплаты сайт сохраняет номер платежа, тариф, сумму, время и числовой идентификатор Telegram плательщика. Данные банковских карт сайт не получает.",
    ]),
    ("Ответственность", "liability", [
        "Материалы блога и результаты инструментов носят информационный характер и предоставляются «как есть».",
        "Владелец не отвечает за ущерб, возникший из-за применения советов и инструментов сайта с нарушением закона или чужих прав.",
        "Сайт может быть временно недоступен из-за обслуживания или сбоев.",
    ]),
    ("Изменение правил и связь", "changes", [
        "Правила могут меняться. Актуальная редакция всегда находится на этой странице, дата последнего изменения указана вверху.",
        "Если вы продолжаете пользоваться сайтом после изменения правил, это значит, что вы согласны с новой редакцией.",
        "Вопросы по правилам и данным можно отправить через форму на странице «Контакты».",
    ]),
]


PRIVACY_DATE = "1 января 2027"
PRIVACY = [
    ("Коротко", "short", [
        "На сайте нет рекламы, аналитики и сторонних счётчиков. Cookies здесь нужны только для работы сайта, поэтому окна с запросом согласия нет: отказываться не от чего.",
        "Если появятся необязательные cookies, например аналитика, сначала откроется окно с выбором, а эта страница будет обновлена.",
    ]),
    ("Какие cookies ставит сайт", "cookies", [
        "cz_lang: выбранный язык интерфейса. Хранится 1 год.",
        "cz_cur: выбранная валюта на странице оплаты. Хранится 1 год.",
        "Cookie сессии: чтобы вы оставались в аккаунте после входа. Скрипты страницы его не видят. Живёт 14 суток, у администратора 1 сутки, при выходе удаляется.",
        "oauth_state и oauth_new: временные cookies входа через Google или GitHub. Живут считанные минуты и защищают вход от подделки запроса.",
        "На учебных стендах Academy, которые открываются на отдельном домене, ставится служебный cookie стенда на 1 час.",
    ]),
    ("Что хранится в браузере", "storage", [
        "Отметки решённых заданий, результаты тестов, настройки приложения Telegram, отметка прочитанных уведомлений и черновик отчёта на экзамене лежат в памяти браузера (localStorage). Очистка данных сайта в браузере удалит их.",
        "Текст, который вы вставили в инструмент на главной, держится в памяти вкладки (sessionStorage) до её закрытия.",
    ]),
    ("Счётчик посетителей и журнал", "counter", [
        "Сайт считает, сколько человек открыло страницы за день. Cookie для этого не нужен: считается обрезанный хеш из IP-адреса и данных браузера, по нему нельзя восстановить ни IP-адрес, ни вас. Сами IP-адрес и браузер для счётчика не сохраняются.",
        "Отдельно, для защиты аккаунтов, в журнал событий (входы, ошибки входа, смена пароля) записывается IP-адрес. Подробности: правила сайта, раздел «Персональные данные».",
        "Для каждого действующего входа сайт хранит короткое название устройства или браузера и примерное место (страну и город по IP-адресу), чтобы вы могли узнать свои входы и закрыть чужие. Эти данные удаляются вместе со входом.",
    ]),
    ("Сторонние сервисы", "third", [
        "Шрифты загружаются с Google Fonts. Поэтому при открытии страницы ваш браузер обращается к серверам Google, и они видят ваш IP-адрес и данные браузера.",
        "Вход через Google или GitHub работает, только если вы сами его выбрали. Пока вы не нажали кнопку входа, данные этим сервисам не передаются.",
        "Сайт работает на хостинге Cloudflare, письма отправляет сервис Resend.",
    ]),
    ("Как управлять данными", "manage", [
        "Cookies и данные сайта можно удалить в настройках браузера. После этого язык сбросится на английский, а вход в аккаунт закончится.",
        "Участие в рейтинге Академии добровольное и по умолчанию выключено. Если вы включили его в приложении CyberZen, другие вошедшие пользователи видят ваш никнейм и очки за решённые задания. Имя, почта и город в рейтинге не показываются. Выключить участие можно там же в любой момент: ваша строка сразу исчезнет из таблицы.",
        "В приложении CyberZen можно добавлять друзей и вызывать их на соревнование. Найти вас можно только по точному никнейму или в рейтинге. Друзьям и тем, кому вы отправили заявку, виден ваш никнейм, а очки видны, только если вы участвуете в рейтинге. Счёт вызова видят оба его участника, даже если они не участвуют в рейтинге. Сайт хранит список друзей, заявки, блокировки и вызовы, вместе с аккаунтом эти данные удаляются.",
        "Вопросы и просьбы удалить данные присылайте через форму на странице «Контакты».",
    ]),
]


def build_terms():
    parts = []
    for n, (title, anchor, clauses) in enumerate(TERMS, 1):
        rows = "\n".join(f'          <p class="clause"><span class="num">{n}.{i}</span> {text}</p>' for i, text in enumerate(clauses, 1))
        parts.append(f'        <h2 id="{anchor}">{n}. {title}</h2>\n{rows}')
    body = head_block("terms", "Правила использования сайта", f"Редакция от {TERMS_DATE}.") + f"""
    <section class="section">
      <div class="wrap terms">
{chr(10).join(parts)}
      </div>
    </section>"""
    return page(title=f"Правила использования сайта — {SITE_NAME}", desc="Правила использования сайта CyberZen и обработка персональных данных.", body=body, active="", canonical="terms")


def build_privacy():
    parts = []
    for n, (title, anchor, clauses) in enumerate(PRIVACY, 1):
        rows = "\n".join(f'          <p class="clause"><span class="num">{n}.{i}</span> {text}</p>' for i, text in enumerate(clauses, 1))
        parts.append(f'        <h2 id="{anchor}">{n}. {title}</h2>\n{rows}')
    body = head_block("privacy", "Cookies и конфиденциальность", f"Редакция от {PRIVACY_DATE}.") + f"""
    <section class="section">
      <div class="wrap terms">
{chr(10).join(parts)}
      </div>
    </section>"""
    return page(title=f"Cookies и конфиденциальность — {SITE_NAME}", desc="Какие cookies ставит сайт CyberZen и что хранится в браузере.", body=body, active="", canonical="privacy")


def build_login():
    form = """          <div class="oauth" hidden>
            <a class="btn" href="/api/oauth/google" data-oauth="google" hidden><svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg><span>Продолжить через Google</span></a>
            <a class="btn" href="/api/oauth/github" data-oauth="github" hidden><svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" fill="currentColor"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg><span>Продолжить через GitHub</span></a>
            <p class="oauth-or">или</p>
          </div>
        <form id="login-form" class="form" novalidate>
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
    form = """          <div class="oauth" hidden>
            <a class="btn" href="/api/oauth/google" data-oauth="google" hidden><svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg><span>Продолжить через Google</span></a>
            <a class="btn" href="/api/oauth/github" data-oauth="github" hidden><svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" fill="currentColor"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg><span>Продолжить через GitHub</span></a>
            <p class="oauth-or">или</p>
          </div>
        <form id="signup-form" class="form" novalidate>
          <label for="s-first">Имя</label>
          <input id="s-first" name="first_name" type="text" maxlength="50" autocomplete="given-name" required>
          <label for="s-last">Фамилия</label>
          <input id="s-last" name="last_name" type="text" maxlength="50" autocomplete="family-name" required>
          <label for="s-user">Никнейм</label>
          <input id="s-user" name="username" type="text" maxlength="24" minlength="3" autocomplete="nickname" spellcheck="false" required aria-describedby="s-user-hint">
          <p class="tool-note" id="s-user-hint">От 3 до 24 знаков: латинские буквы, цифры, точка, дефис и подчёркивание.</p>
          <p class="result" id="s-user-state" role="status" aria-live="polite"></p>
          <label for="a-email" data-i18n="au.email">Почта</label>
          <input id="a-email" name="email" type="email" maxlength="254" autocomplete="username" required>
          <label for="a-pw" data-i18n="au.password">Пароль</label>
          <input id="a-pw" name="password" type="password" maxlength="128" minlength="12" autocomplete="new-password" required aria-describedby="a-hint">
          <p class="tool-note" id="a-hint" data-i18n="au.pw.hint">Не короче 12 символов. Лучше парольная фраза из нескольких слов.</p>
          <label for="a-pw2">Повторите пароль</label>
          <input id="a-pw2" name="password2" type="password" maxlength="128" minlength="12" autocomplete="new-password" required>
          <label class="check"><input type="checkbox" id="s-terms" name="terms" required> <span>Я прочитал(а) и принимаю <a href="/terms" target="_blank" rel="noopener">правила использования сайта</a> и <a href="/terms#data" target="_blank" rel="noopener">условия обработки персональных данных</a>.</span></label>
          <button class="btn primary" type="submit" data-i18n="au.btn.signup">Создать аккаунт</button>
          <p class="result" id="a-status" role="status"></p>
        </form>
        <p class="tool-note"><span data-i18n="au.has">Уже есть аккаунт?</span> <a href="/login" data-i18n="auth.login">Войти</a></p>"""
    return form_page("au.signup", "Регистрация", "Мы отправим на почту ссылку для подтверждения.", "$ useradd", form, "signup", "Регистрация")


def build_welcome():
    form = """        <form id="welcome-form" class="form" novalidate>
          <p class="tool-note" id="w-email"></p>
          <label for="w-first">Имя</label>
          <input id="w-first" name="first_name" type="text" maxlength="50" autocomplete="given-name" required>
          <label for="w-last">Фамилия</label>
          <input id="w-last" name="last_name" type="text" maxlength="50" autocomplete="family-name" required>
          <label for="w-user">Никнейм</label>
          <input id="w-user" name="username" type="text" maxlength="24" minlength="3" autocomplete="nickname" spellcheck="false" required>
          <p class="tool-note">От 3 до 24 знаков: латинские буквы, цифры, точка, дефис и подчёркивание.</p>
          <p class="result" id="w-user-state" role="status" aria-live="polite"></p>
          <label class="check"><input type="checkbox" name="terms" required> <span>Я прочитал(а) и принимаю <a href="/terms" target="_blank" rel="noopener">правила использования сайта</a> и <a href="/terms#data" target="_blank" rel="noopener">условия обработки персональных данных</a>.</span></label>
          <button class="btn primary" type="submit" data-i18n="au.btn.signup">Создать аккаунт</button>
          <p class="result" id="a-status" role="status"></p>
        </form>"""
    return form_page("au.welcome", "Почти готово", "Выберите никнейм, чтобы завершить регистрацию.", "$ useradd", form, "welcome", "Регистрация")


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
          <div id="pw-code-box" class="form" hidden>
            <label for="pw-code" data-i18n="au.f.code">Код 2FA из приложения или резервный код</label>
            <input id="pw-code" name="code" type="text" maxlength="32" autocomplete="one-time-code" spellcheck="false">
          </div>
          <button class="btn primary" type="submit" data-i18n="au.reset.btn">Сохранить пароль</button>
          <p class="result" id="a-status" role="status"></p>
        </form>
        <p><a class="btn" id="reset-go" href="/login" hidden data-i18n="au.v.go">Перейти ко входу</a></p>"""
    return form_page("au.reset", "Новый пароль", "Придумай новый пароль для аккаунта.", "$ passwd", form, "reset", "Новый пароль")


def build_verify():
    form = """        <p class="result" id="a-status" role="status" data-level="warn" data-i18n="au.v.wait">Проверяем ссылку…</p>
        <form id="verify-form" class="form" novalidate hidden>
          <label for="a-pw">Пароль, который вы задали при регистрации</label>
          <input id="a-pw" name="password" type="password" maxlength="128" autocomplete="current-password" required>
          <button class="btn primary" type="submit">Подтвердить почту</button>
        </form>
        <p class="tool-note" id="v-forgot" hidden>Не помните пароль или регистрировались не вы? <a href="/forgot">Задайте новый по ссылке на почту</a>: это тоже подтвердит адрес.</p>
        <p><a class="btn primary" id="v-go" href="/login" hidden data-i18n="au.v.go">Перейти ко входу</a></p>"""
    return form_page("au.verify", "Подтверждение почты", "Введите пароль, чтобы подтвердить адрес.", "$ verify", form, "verify", "Подтверждение почты")


def build_account():
    form = """        <div id="acc" hidden>
          <div class="acc-head">
            <span class="acc-ava" id="acc-ava" aria-hidden="true">?</span>
            <div class="acc-who">
              <div class="acc-name" id="acc-name"></div>
              <div class="acc-since" id="acc-since"></div>
            </div>
          </div>
          <div class="acc-tiles" id="acc-tiles" hidden>
            <div class="acc-tile"><div class="acc-v" id="acc-t-sess">—</div><div class="acc-l">Активных входов</div></div>
            <div class="acc-tile"><div class="acc-v" id="acc-t-prev">—</div><div class="acc-l">Предыдущий вход</div></div>
          </div>
          <p class="tool-note" id="acc-role" hidden></p>
          <p class="tool-note" id="acc-mfa"></p>
          <p><a class="btn primary" id="acc-mfa-link" href="/mfa" hidden data-i18n="au.a.mfa.go">Пройти второй шаг</a></p>
          <div class="term sub-term" id="sub-term" data-noi18n hidden><div class="term-bar">cyberzen: ~/account</div><div class="term-body sub-out" aria-live="polite"></div></div>
          <section class="acc-card" aria-labelledby="p-title">
          <h2 id="p-title">Профиль</h2>
          <p class="tool-note" id="p-admin-note" hidden>Вы администратор. Личные данные необязательны. <a href="/admin">Открыть админ-панель</a></p>
          <form id="profile-form" class="form" novalidate>
            <label for="p-email">Почта</label>
            <input id="p-email" name="email" type="email" disabled aria-describedby="p-email-hint">
            <p class="tool-note" id="p-email-hint">Почту изменить нельзя: она нужна для входа и писем.</p>
            <label for="p-user">Никнейм</label>
            <input id="p-user" name="username" type="text" maxlength="24" minlength="3" autocomplete="nickname" spellcheck="false" aria-describedby="p-user-hint">
            <p class="tool-note" id="p-user-hint">От 3 до 24 знаков: латинские буквы, цифры, точка, дефис, подчёркивание. Менять можно не чаще трёх раз в сутки.</p>
            <p class="result" id="p-user-state" role="status" aria-live="polite"></p>
            <label for="p-last">Фамилия</label>
            <input id="p-last" name="last_name" type="text" maxlength="50" autocomplete="family-name" required>
            <label for="p-first">Имя</label>
            <input id="p-first" name="first_name" type="text" maxlength="50" autocomplete="given-name" required>
            <label for="p-middle">Отчество (если есть)</label>
            <input id="p-middle" name="middle_name" type="text" maxlength="50" autocomplete="additional-name">
            <label for="p-birth">Дата рождения (по желанию)</label>
            <input id="p-birth" name="birth_date" type="date" min="1900-01-01" autocomplete="bday">
            <label for="p-country">Страна (по желанию)</label>
            <select id="p-country" name="country" autocomplete="country-name">
              <option value="">Выберите страну</option>
            </select>
            <label for="p-city">Город (по желанию)</label>
            <select id="p-city" name="city" autocomplete="address-level2" disabled>
              <option value="">Сначала выберите страну</option>
            </select>
            <input id="p-city-other" name="city_other" type="text" maxlength="60" placeholder="Название города" aria-label="Название города" hidden>
            <button class="btn primary" type="submit">Сохранить профиль</button>
          </form>
          </section>
          <section class="acc-card" aria-labelledby="s-title">
          <h2 id="s-title">Безопасность</h2>
          <h3 class="acc-h3">Активные входы</h3>
          <ul class="acc-sess" id="acc-sess" aria-live="polite"></ul>
          <p class="tool-note" id="acc-sess-place" hidden>Место определяется по IP-адресу примерно, с VPN оно будет другим.</p>
          <p class="tool-note" id="acc-sess-note"></p>
          <button class="btn" type="button" id="acc-others" hidden>Выйти на других устройствах</button>
          <p class="result" id="acc-others-state" role="status" aria-live="polite"></p>
          <h3 class="acc-h3" data-i18n="au.chg.title">Сменить пароль</h3>
          <form id="change-form" class="form" novalidate>
            <label for="c-cur" data-i18n="au.chg.cur">Текущий пароль</label>
            <input id="c-cur" name="current" type="password" maxlength="128" autocomplete="current-password" required>
            <label for="c-new" data-i18n="au.reset.new">Новый пароль</label>
            <input id="c-new" name="password" type="password" maxlength="128" minlength="12" autocomplete="new-password" required>
            <div id="pw-code-box" class="form" hidden>
              <label for="pw-code" data-i18n="au.f.code">Код 2FA из приложения или резервный код</label>
              <input id="pw-code" name="code" type="text" maxlength="32" autocomplete="one-time-code" spellcheck="false">
            </div>
            <p class="tool-note" data-i18n="au.chg.note">После смены все остальные входы закроются, а на почту придёт уведомление.</p>
            <button class="btn primary" type="submit" data-i18n="au.chg.btn">Сменить пароль</button>
          </form>
          </section>
        </div>
        <p class="result" id="a-status" role="status" data-level="warn" data-i18n="au.v.wait">Проверяем ссылку…</p>"""
    return form_page("au.account", "Аккаунт", "Твой профиль на сайте.", "$ whoami", form, "account", "Аккаунт")


def build_mfa():
    form = """        <p class="result" id="a-status" role="status"></p>

        <div id="mfa-enroll" hidden>
          <div id="mfa-choice" hidden>
            <p data-i18n="au.mfa.choice.intro">Выбери, чем подтверждать вход. Позже способ можно добавить или сменить в админке.</p>
            <p class="mfa-pick">
              <button class="btn primary" type="button" id="mfa-pick-app" data-i18n="au.mfa.choice.app">Приложение-аутентификатор</button>
              <button class="btn" type="button" id="mfa-pick-tg" data-i18n="au.mfa.choice.tg">Telegram</button>
            </p>
          </div>
          <div id="mfa-app">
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
          </div>
          <div id="mfa-codes-box" hidden>
            <h2 data-i18n="au.mfa.codes.title">Резервные коды</h2>
            <p class="result" data-level="warn" data-i18n="au.mfa.codes.warn">Сохрани эти 8 кодов в надёжном месте (менеджер паролей или бумага). Каждый подходит один раз и заменяет код из приложения, если потеряешь телефон. Больше они показаны не будут.</p>
            <pre class="map" id="mfa-codes"></pre>
            <p><a class="btn primary" href="/account" data-i18n="au.mfa.done">Продолжить</a></p>
          </div>
        </div>

        <div id="mfa-tg" class="tg-box" hidden>
          <div class="tg-card" data-state="idle">
            <p class="tg-kicker" data-i18n="au.mfa.tg.kicker">Подтверждение в Telegram</p>
            <div id="tg-idle">
              <p data-i18n="au.mfa.tg.intro">Нажми кнопку: бот пришлёт шесть чисел. Выбери то, что покажет этот экран.</p>
              <button class="btn primary" type="button" id="tg-start" data-i18n="au.mfa.tg.start">Подтвердить в Telegram</button>
            </div>
            <div id="tg-wait" hidden>
              <div class="tg-ring">
                <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
                  <circle class="tg-track" cx="60" cy="60" r="54"/>
                  <circle class="tg-prog" id="tg-prog" cx="60" cy="60" r="54" transform="rotate(-90 60 60)" stroke-dasharray="339.292" stroke-dashoffset="0"/>
                </svg>
                <output class="tg-code" id="tg-code" aria-label="Число для подтверждения"></output>
              </div>
              <p class="tg-hint" data-i18n="au.mfa.tg.hint">Нажми это число в Telegram</p>
              <p class="tg-left" id="tg-left"></p>
            </div>
            <p id="tg-relogin" hidden><a class="btn" href="/login" data-i18n="au.mfa.tg.relogin">Вернуться ко входу</a></p>
          </div>
          <p id="mfa-toggle-wrap"><button class="tg-link" type="button" id="mfa-toggle" data-i18n="au.mfa.tg.toggle">Ввести код из приложения вместо этого</button></p>
        </div>

        <form id="mfa-verify-form" class="form" novalidate hidden>
          <p data-i18n="au.mfa.verify.intro">Введи 6-значный код из приложения или резервный код.</p>
          <label for="m-code2" data-i18n="au.mfa.verify.code">Код</label>
          <input id="m-code2" name="code" type="text" autocomplete="one-time-code" maxlength="32" required>
          <button class="btn primary" type="submit" data-i18n="au.mfa.verify.btn">Подтвердить</button>
        </form>"""
    return form_page("au.mfa", "Двухфакторная защита", "Для администратора пароля мало: нужно второе подтверждение.", "$ 2fa", form, "mfa", "Двухфакторная защита")


def build_admin():
    ui = """        <p class="result" id="a-status" role="status" data-level="warn" data-i18n="au.v.wait">Проверяем доступ…</p>
        <div id="admin-app" hidden>
          <div class="filters" id="admin-tabs" role="tablist" aria-label="Разделы админ-панели"></div>
          <div id="admin-view"></div>
        </div>"""
    return form_page("au.admin", "Админ-панель", "Контент, сообщения, пользователи и журнал.", "$ sudo", ui, "admin", "Админ-панель", scripts=("admin.js",))


def build_404():
    body = """    <section class="page-head e404">
      <div class="wrap">
        <h1>404</h1>
        <h2>Страница не найдена</h2>
        <p>Возможно, страница была удалена или вы ввели неправильный адрес.</p>
        <p><a class="btn outline" href="/">На главную →</a></p>
      </div>
    </section>"""
    return page(title=f"404 — {SITE_NAME}", desc="Страница не найдена.", body=body, active="", canonical="404")


def build_games():
    """Мини-игры на game.cyberzen.uz. Свой вид: ни шапки, ни стилей основного сайта."""
    body = (ROOT / "content" / "games.html").read_text(encoding="utf-8")
    desc = "Tört bepul öyin: fişingni top, kodni oç, şifrni öqi, xavfli faylni töxtat."
    return f"""<!DOCTYPE html>
<html lang="uz">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="{esc(CSP)}">
  <title>Hiyla bozori</title>
  <meta name="description" content="{desc}">
  <link rel="canonical" href="https://game.cyberzen.uz/">
  <meta property="og:title" content="Hiyla bozori">
  <meta property="og:description" content="{desc}">
  <meta name="theme-color" content="#12b3c7">
  <link rel="icon" href="/assets/games.svg" type="image/svg+xml">
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Dela+Gothic+One&amp;family=Geologica:wght@400;600;800&amp;display=swap">
  <link rel="stylesheet" href="/assets/css/games.css?v={ASSET_V}">
</head>
<body>
{body}  <script src="/assets/js/games.js?v={ASSET_V}" defer></script>
</body>
</html>
"""


def main():
    out = {
        "cyphern.html": build_decode(),
        "404.html": build_404(),
        "terms.html": build_terms(),
        "privacy.html": build_privacy(),
        "login.html": build_login(),
        "signup.html": build_signup(),
        "welcome.html": build_welcome(),
        "verify.html": build_verify(),
        "account.html": build_account(),
        "mfa.html": build_mfa(),
        "forgot.html": build_forgot(),
        "reset.html": build_reset(),
        "admin.html": build_admin(),
        "game.html": build_games(),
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
    shutil.copyfile(ROOT / "assets" / "favicon.ico", DIST / "favicon.ico")
    # sitemap.xml отдаёт сервер (functions/sitemap.xml.js): он знает про статьи и страницы из базы
    (DIST / "robots.txt").write_text(
        "User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /account\nDisallow: /login\nDisallow: /signup\nDisallow: /welcome\nDisallow: /forgot\nDisallow: /reset\n"
        f"Disallow: /mfa\nDisallow: /verify\nDisallow: /api/\n\nSitemap: {SITE_URL}sitemap.xml\n",
        encoding="utf-8", newline="\n")
    print(f"built {len(out)} files + robots.txt")


if __name__ == "__main__":
    main()
