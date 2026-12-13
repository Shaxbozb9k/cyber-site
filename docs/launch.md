# Запуск сайта: пошаговая инструкция

Эти шаги я не могу выполнить за тебя: они требуют твоих аккаунтов, а покупка домена платная. Всё остальное в проекте уже готово.

## 0. Перед запуском

- [ ] В `scripts/build.py` заменить в форме `you@example.com` (атрибут `data-to`) на свою почту.
- [ ] Проверить текст «Обо мне», навыки и проекты на странице портфолио: там общие формулировки, поправь на свои.
- [ ] После правок пересобрать сайт: `python -I scripts/build.py`
- [ ] Загрузить изменения на GitHub (`git push`).

## 1. Выложить сайт (выбери один вариант)

### Вариант А. Cloudflare Pages (рекомендую)
Подходит лучше всего: понимает файл `_headers`, значит заголовки безопасности заработают сразу.

1. Зарегистрируйся на cloudflare.com (бесплатно).
2. Workers & Pages → Create → Pages → Connect to Git → выбери репозиторий `cyber-site`.
3. Build command: пусто. Build output directory: `/` (корень).
4. Сайт откроется по адресу вида `cyber-site.pages.dev` и сразу по HTTPS.

### Вариант Б. GitHub Pages (проще, но без заголовков)
1. Репозиторий → Settings → Pages → Source: ветка `main`, папка `/ (root)`.
2. Сайт откроется по адресу `https://shaxbozb9k.github.io/cyber-site/`.
3. `_headers` здесь не читается: защита держится только на CSP из `<meta>`. Остальные заголовки нужно задать через Cloudflare перед сайтом.

## 2. Свой домен (платно, решение за тобой)

1. Купи домен у регистратора (например, `cyberzen.uz` или `.com`). Цена зависит от зоны.
2. В Cloudflare: Add a site → введи домен → бесплатный план.
3. У регистратора замени nameservers на те, что покажет Cloudflare.
4. В Cloudflare Pages: проект → Custom domains → добавь домен.
5. В `scripts/build.py` поменяй `SITE_URL` на свой домен и пересобери сайт (иначе `sitemap.xml` и canonical будут вести на старый адрес).

## 3. HTTPS и защита в Cloudflare

Подробности и объяснение: `docs/security-report.md`, разделы 1 и 5.

- [ ] SSL/TLS → режим **Full (strict)**
- [ ] SSL/TLS → Edge Certificates → **Always Use HTTPS**: вкл.
- [ ] Минимальная версия TLS: **1.2**
- [ ] HSTS: вкл., `max-age` 12 месяцев, includeSubDomains (без preload)
- [ ] DNS → **DNSSEC**: вкл. и добавить DS-запись у регистратора
- [ ] Security → WAF → Managed rules: вкл.
- [ ] Security → Bots → **Bot Fight Mode**: вкл.
- [ ] Rate limiting: правило на 100 запросов в минуту

## 4. Поиск: Google Search Console

1. search.google.com/search-console → Add property → выбери **Domain**.
2. Cloudflare сам добавит TXT-запись для подтверждения (кнопка в Search Console).
3. Sitemaps → добавь `sitemap.xml`.
4. Файлы `sitemap.xml` и `robots.txt` уже созданы сборкой.

## 5. Проверка после запуска

- [ ] securityheaders.com → оценка A или выше
- [ ] ssllabs.com/ssltest → оценка A
- [ ] Открыть каждую страницу, переключить RU/UZ, попробовать все 4 инструмента
- [ ] Проверить сайт на телефоне
- [ ] Отправить тестовое сообщение через форму

## 6. Дальше

- Перевод статей на узбекский (сейчас интерфейс двуязычный, статьи на русском).
- Новые статьи: файл в `content/blog/` и `python -I scripts/build.py`.
- Скачать шрифты на свой сервер, чтобы убрать зависимость от Google (см. отчёт о защите, раздел 2).
