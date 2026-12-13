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
    ("/blog", "blog", "блог"),
    ("/lab", "lab", "лаборатория"),
    ("/decode", "decode", "декодер"),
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
  <meta name="theme-color" content="#000000">
{robots}  <title>{title if shell else esc(title)}</title>
  <meta name="description" content="{desc if shell else esc(desc)}">
  <link rel="canonical" href="{canon}">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Unbounded:wght@700;800&family=Onest:wght@400;500;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/assets/css/main.css">
{script_tags}
</head>
<body>
  <a class="skip" href="#main" data-i18n="skip">Перейти к содержимому</a>

  <header class="site-header">
    <div class="wrap">
      <a class="logo glitch" href="/">{SITE_NAME}<span class="caret" aria-hidden="true">_</span></a>
      <button class="menu-btn" type="button" aria-expanded="false" aria-controls="nav" data-i18n="menu">меню</button>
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
      <p>© <span id="year">2026</span> Шалбос</p>
      <p data-i18n="footer.note">Тестирую только с разрешения.</p>
      <p class="foot-nav"><a href="/blog#tips">советы</a> <a href="/portfolio#contact">контакты</a></p>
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


def head_block(key, h1, lead, cmd=""):
    """Шапка страницы. Параметр cmd оставлен для совместимости со старыми вызовами и не выводится."""
    return f"""    <section class="page-head">
      <div class="wrap">
        <h1 data-i18n="{key}.title">{h1}</h1>
        <p data-i18n="{key}.lead">{lead}</p>
      </div>
    </section>"""


# ---------- лаборатория ----------
LAB_CATS = [
    ("pass", "Пароли", "Проверка стойкости и создание надёжных паролей."),
    ("crypto", "Хеши и шифры", "Хеш-суммы и простые шифры для учебных задач."),
    ("analyze", "Анализ", "Разбор подозрительных ссылок и токенов."),
]


def win(slug, title, inner):
    return f"""          <div class="term" role="group" aria-label="Инструмент: {esc(title)}">
            <div class="term-bar"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span>cyberzen ~ {slug}</span></div>
            <div class="term-body">
{inner}
            </div>
          </div>"""


def lab_tool(slug, title, lead, facts, inner):
    dl = "\n".join(f"            <dt>{k}</dt>\n            <dd>{v}</dd>" for k, v in facts)
    return f"""        <article class="lab-tool" id="{slug}">
          <div class="lab-info">
            <h3>{title}</h3>
            <p class="lab-lead">{lead}</p>
            <dl class="facts">
{dl}
            </dl>
          </div>
{win(slug, title, inner)}
        </article>"""


TOOL_PASSWORD = """              <p class="tool-note">Введи пароль, чтобы оценить его стойкость. Лучше проверять похожий, а не настоящий.</p>
              <label for="pw-in">Пароль</label>
              <input id="pw-in" type="password" autocomplete="off" spellcheck="false" maxlength="128">
              <label class="check"><input type="checkbox" id="pw-show"> <span>показать пароль</span></label>
              <div class="meter" aria-hidden="true"><div class="meter-bar" id="pw-bar" data-level="0"></div></div>
              <p class="result" id="pw-out" aria-live="polite"></p>
              <ul class="advice" id="pw-tips"></ul>"""

TOOL_GENERATOR = """              <p class="tool-note">Случайные пароли из защищённого генератора браузера.</p>
              <label for="gen-len"><span>Длина</span>: <output id="gen-len-out">16</output></label>
              <input id="gen-len" type="range" min="8" max="64" value="16">
              <div class="checks">
                <label class="check"><input type="checkbox" id="gen-lower" checked> <span>строчные</span></label>
                <label class="check"><input type="checkbox" id="gen-upper" checked> <span>заглавные</span></label>
                <label class="check"><input type="checkbox" id="gen-digits" checked> <span>цифры</span></label>
                <label class="check"><input type="checkbox" id="gen-symbols" checked> <span>символы</span></label>
              </div>
              <div class="row">
                <input id="gen-out" type="text" readonly aria-label="Пароль">
                <button class="btn" type="button" id="gen-copy">Копировать</button>
              </div>
              <button class="btn primary" type="button" id="gen-btn">Сгенерировать</button>
              <p class="result" id="gen-status" aria-live="polite"></p>"""

TOOL_HASH = """              <p class="tool-note">Хеш считается из текста, который ты введёшь. MD5 и SHA-1 не годятся для защиты, их используют только для сверки.</p>
              <label for="h-in">Текст</label>
              <textarea id="h-in" rows="3" spellcheck="false"></textarea>
              <dl class="hashes">
                <dt>MD5</dt><dd><code id="h-md5"></code></dd>
                <dt>SHA-1</dt><dd><code id="h-sha1"></code></dd>
                <dt>SHA-256</dt><dd><code id="h-sha"></code></dd>
                <dt>SHA-512</dt><dd><code id="h-sha512"></code></dd>
              </dl>"""

TOOL_CAESAR = """              <label for="c-in">Текст</label>
              <textarea id="c-in" rows="3" spellcheck="false"></textarea>
              <div class="grid2">
                <div>
                  <label for="c-alpha">Алфавит</label>
                  <select id="c-alpha">
                    <option value="lat">латиница (26 букв)</option>
                    <option value="cyr">кириллица (33 буквы)</option>
                  </select>
                </div>
                <div>
                  <label for="c-shift">Сдвиг</label>
                  <input id="c-shift" type="number" min="0" max="32" value="3">
                </div>
              </div>
              <div class="checks">
                <label class="check"><input type="radio" name="c-dir" value="enc" checked> <span>зашифровать</span></label>
                <label class="check"><input type="radio" name="c-dir" value="dec"> <span>расшифровать</span></label>
                <button class="btn small" type="button" id="c-rot13">ROT13</button>
              </div>
              <label for="c-out">Результат</label>
              <textarea id="c-out" rows="3" readonly></textarea>
              <details class="brute">
                <summary>Показать все сдвиги</summary>
                <pre id="c-brute" class="map"></pre>
              </details>"""

TOOL_PHISHING = """              <p class="tool-note">Ссылка не открывается и никуда не отправляется: анализируется только её адрес.</p>
              <label for="ph-in">Ссылка</label>
              <input id="ph-in" type="text" autocomplete="off" spellcheck="false" maxlength="2048" placeholder="https://example.com/login">
              <button class="btn primary" type="button" id="ph-btn">Проверить</button>
              <p class="result" id="ph-out" aria-live="polite"></p>
              <ul class="advice" id="ph-why"></ul>
              <p class="tool-note">Это грубая оценка по признакам адреса, а не гарантия. Если сомневаешься, не открывай ссылку.</p>"""

TOOL_JWT = """              <p class="tool-note">Не вставляй живые токены чужих сервисов. Подпись не проверяется: для этого нужен ключ.</p>
              <label for="j-in">Токен JWT</label>
              <textarea id="j-in" rows="4" spellcheck="false"></textarea>
              <div class="row">
                <button class="btn" type="button" id="j-sample">Вставить пример</button>
              </div>
              <p class="result" id="j-status" aria-live="polite"></p>
              <ul class="advice" id="j-checks"></ul>
              <div id="j-parts" hidden>
                <p class="tool-note">Заголовок</p>
                <pre class="map" id="j-head"></pre>
                <p class="tool-note">Данные (payload)</p>
                <pre class="map" id="j-body"></pre>
              </div>"""

LAB_TOOLS = {
    "pass": [
        ("password", "Проверка пароля",
         "Оценивает, как быстро пароль подберут, и подсказывает, что в нём слабое.",
         [("Что делает", "Считает стойкость пароля в битах и показывает уровень: от «очень слабый» до «надёжный». Рядом выводит конкретные советы."),
          ("Как работает", "Берёт длину и набор символов, затем вычитает за последовательности вроде abc и qwe, повторы, популярные пароли и шаблон «слово + цифры». Фраза из нескольких слов считается по словам, а не по буквам."),
          ("Когда нужен", "Перед тем как придумать новый пароль, или чтобы понять, почему привычный вариант считается слабым."),
          ("Пример", "<code>Tashkent2026!</code> выглядит сложным, но это слово с цифрами в конце. Такие шаблоны подбирают первыми, поэтому оценка низкая.")],
         TOOL_PASSWORD),
        ("generator", "Генератор паролей",
         "Создаёт случайные пароли нужной длины.",
         [("Что делает", "Выдаёт пароль из выбранных наборов символов: строчные, заглавные, цифры, знаки."),
          ("Как работает", "Использует защищённый генератор случайных чисел браузера (crypto.getRandomValues) и выбирает символы без перекоса. В пароле гарантированно есть хотя бы один символ каждого выбранного набора."),
          ("Когда нужен", "Для нового аккаунта, который ты сохранишь в менеджере паролей. Запоминать такой пароль не нужно."),
          ("Пример", "Длина 20 со всеми наборами даёт строку вроде <code>k#8Qv-2mZp!x7Rw4Lc&amp;J</code>. Каждый раз новую.")],
         TOOL_GENERATOR),
    ],
    "crypto": [
        ("hash", "Хеши: MD5, SHA-1, SHA-256, SHA-512",
         "Считает контрольную сумму текста четырьмя алгоритмами.",
         [("Что делает", "Превращает любой текст в строку фиксированной длины. Результат называют хешем."),
          ("Как работает", "Функция односторонняя: из текста хеш получить легко, а обратно восстановить нельзя. Один и тот же текст всегда даёт один и тот же хеш, а изменение одной буквы меняет его целиком."),
          ("Когда нужен", "Чтобы сверить скачанный файл с опубликованной суммой или понять, как сайты хранят пароли. MD5 и SHA-1 устарели для защиты: для них находят коллизии."),
          ("Пример", "Для слова <code>hello</code> SHA-256 начинается с <code>2cf24dba5fb0a30e</code>, а MD5 равен <code>5d41402abc4b2a76b9719d911017c592</code>.")],
         TOOL_HASH),
        ("caesar", "Шифр Цезаря и ROT13",
         "Сдвигает каждую букву алфавита на заданное число позиций.",
         [("Что делает", "Шифрует и расшифровывает текст сдвигом букв. Работает с латиницей и кириллицей, регистр сохраняется."),
          ("Как работает", "Буква заменяется на ту, что стоит через N мест в алфавите. ROT13 это сдвиг на 13 в латинице: применил дважды и получил исходный текст. Кнопка «Показать все сдвиги» перебирает все варианты."),
          ("Когда нужен", "В учебных задачах и CTF, где встречается простой шифр. Для настоящей защиты он не годится: вариантов всего 25 для латиницы, их перебирают за секунды."),
          ("Пример", "<code>Hello</code> со сдвигом 3 превращается в <code>Khoor</code>. Расшифруй со сдвигом 3 и вернёшь <code>Hello</code>.")],
         TOOL_CAESAR),
    ],
    "analyze": [
        ("phishing", "Проверка ссылки на фишинг",
         "Ищет в адресе признаки поддельного сайта.",
         [("Что делает", "Разбирает адрес и показывает, что в нём подозрительно: подмена бренда, IP вместо имени, символ @, сокращатели ссылок, странные зоны."),
          ("Как работает", "Ссылка не открывается и никуда не отправляется. Скрипт смотрит только на текст адреса и складывает баллы за каждый найденный признак."),
          ("Когда нужен", "Когда пришла ссылка в сообщении и не ясно, можно ли ей доверять. Результат это подсказка, а не гарантия."),
          ("Пример", "<code>https://paypal.com.secure-login.top/verify</code>: настоящий домен здесь <code>secure-login.top</code>, а PayPal в начале нужен для маскировки.")],
         TOOL_PHISHING),
        ("jwt", "Декодер JWT",
         "Показывает, что внутри токена входа, и проверяет срок действия.",
         [("Что делает", "Разбирает токен JWT на заголовок и данные, переводит даты в понятный вид и сообщает, истёк ли токен."),
          ("Как работает", "JWT состоит из трёх частей через точку: заголовок, данные и подпись. Первые две закодированы в Base64 URL-safe, поэтому читаются без ключа. Подпись скрипт не проверяет."),
          ("Когда нужен", "При разборе работы входа на сайте, отладке или CTF. Важно помнить, что содержимое токена видно всем, поэтому секреты в нём хранить нельзя."),
          ("Пример", "Кнопка «Вставить пример» подставляет учебный токен: в нём поле <code>sub</code> и дата выпуска <code>iat</code>.")],
         TOOL_JWT),
    ],
}


def build_lab():
    chips = ['          <button type="button" class="chip" data-cat-filter="all" aria-pressed="true">все</button>']
    chips += [f'          <button type="button" class="chip" data-cat-filter="{k}" aria-pressed="false">{esc(n)}</button>' for k, n, _ in LAB_CATS]
    sections = []
    for key, name, desc in LAB_CATS:
        tools = "\n".join(lab_tool(*t) for t in LAB_TOOLS[key])
        sections.append(f"""    <section class="section lab-cat" id="cat-{key}" data-cat="{key}">
      <div class="wrap">
        <h2>{esc(name)}</h2>
        <p class="cat-desc">{esc(desc)}</p>
{tools}
      </div>
    </section>""")
    body = f"""{head_block('lab', 'Лаборатория', 'Инструменты по кибербезопасности, которые работают прямо в браузере. Данные никуда не отправляются: всё считается на твоём устройстве. Кодировки и декодеры вынесены в раздел <a href="/decode">Декодер</a>.')}

    <div class="lab-filter">
      <div class="wrap">
        <div class="filters" role="group" aria-label="Категории">
{chr(10).join(chips)}
        </div>
      </div>
    </div>

{chr(10).join(sections)}"""
    return page(title=f"Лаборатория — {SITE_NAME}",
                desc="Проверка пароля, генератор, хеши, шифр Цезаря, декодер JWT и проверка ссылки на фишинг: всё в браузере.",
                body=body, active="lab", scripts=("hashlib.js", "tools.js", "lab.js"), canonical="lab")


# ---------- декодер ----------
DC_CATS = [("all", "все"), ("str", "кодировки"), ("text", "текст"), ("num", "числа"), ("date", "дата"), ("color", "цвет"), ("cipher", "шифры"), ("hash", "хеши")]
DC_SAMPLES = [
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


def build_decode():
    chips = "\n".join(
        f'          <button type="button" class="chip" data-dc-cat="{k}" aria-pressed="{"true" if k == "all" else "false"}">{esc(n)}</button>'
        for k, n in DC_CATS)
    samples = "\n".join(f'              <button type="button" class="chip" data-dc-sample="{esc(v)}">{esc(n)}</button>' for v, n in DC_SAMPLES)
    signs = "\n".join(f"          <div><dt>{esc(k)}</dt><dd>{esc(v)}</dd></div>" for k, v in DC_SIGNS)
    body = f"""{head_block('decode', 'Декодер', 'Вставь строку, число, дату или цвет. Сайт сразу покажет результат во всех кодировках и шифрах: так находят, чем закодирован текст. Всё считается в твоём браузере.')}

    <section class="section dc-section">
      <div class="wrap">
        <div class="term" role="group" aria-label="Декодер">
          <div class="term-bar"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span>cyberzen ~ decode</span></div>
          <div class="term-body">
            <label for="d-in">Что раскодировать или закодировать</label>
            <textarea id="d-in" rows="4" maxlength="20000" spellcheck="false" autocomplete="off"></textarea>
            <div class="dc-samples">
              <span class="tool-note">Примеры:</span>
{samples}
            </div>
            <div class="grid2">
              <div>
                <label for="d-cs">Кодировка символов</label>
                <select id="d-cs">
                  <option value="utf-8">UTF-8</option>
                  <option value="windows-1251">Windows-1251</option>
                  <option value="koi8-r">KOI8-R</option>
                  <option value="ibm866">CP866 (DOS)</option>
                  <option value="iso-8859-5">ISO-8859-5</option>
                  <option value="windows-1252">Windows-1252 (Latin-1)</option>
                  <option value="utf-16le">UTF-16LE</option>
                </select>
              </div>
              <div>
                <label for="d-shift">Сдвиг для шифра Цезаря</label>
                <input id="d-shift" type="number" min="1" max="32" value="3">
              </div>
            </div>
            <div class="row"><button class="btn" type="button" id="d-clear">Очистить</button></div>
          </div>
        </div>

        <div class="filters dc-filters" role="group" aria-label="Группы схем">
{chips}
        </div>
        <p class="result" id="d-info" aria-live="polite">Введи строку, число, дату или цвет, и результаты появятся ниже.</p>
        <div class="dc-results" id="d-results"></div>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <h2>Как понять, что перед тобой</h2>
        <p class="cat-desc">Кодирование не прячет данные: любой может его обратить. Это просто другая запись тех же байтов. Вот признаки самых частых форматов.</p>
        <dl class="facts signs">
{signs}
        </dl>
        <p class="tool-note">Кодировка символов влияет на схемы, которые работают с байтами: Base64, Base32, hex, URL и хеши. Если после раскодирования выходят странные символы, попробуй Windows-1251 или KOI8-R.</p>
      </div>
    </section>"""
    return page(title=f"Декодер — {SITE_NAME}",
                desc="Вставь строку, число, дату или цвет и сразу увидишь результат в Base64, Base32, URL, Hex, Punycode, Морзе, шифрах и хешах.",
                body=body, active="decode", scripts=("hashlib.js", "decode.js"), canonical="decode")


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
        <h1>404</h1>
        <p data-i18n="e404.lead">Такой страницы нет. Возможно, ссылка устарела.</p>
        <p><a class="btn primary" href="/" data-i18n="e404.home">На главную</a></p>
      </div>
    </section>"""
    return page(title=f"404 — {SITE_NAME}", desc="Страница не найдена.", body=body, active="", canonical="404")


def main():
    out = {
        "lab.html": build_lab(),
        "decode.html": build_decode(),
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
