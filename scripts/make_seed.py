"""Одноразовый перенос существующего контента в базу: пишет migrations/0004_seed_content.sql.

Запуск из корня проекта:  python -I scripts/make_seed.py
Источники: content/blog/*.html (статьи), советы и их узбекский перевод из assets/js/main.js,
тексты портфолио (заданы ниже). После применения миграции контент правится в админ-панели.
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NOW = 1797120000  # 2026-12-13: фиксированное время, чтобы миграция была воспроизводимой


def q(s):
    """Строка для SQL: одинарные кавычки удваиваются."""
    return "'" + str(s).replace("'", "''") + "'"


def posts():
    out = []
    for f in sorted((ROOT / "content" / "blog").glob("*.html")):
        raw = f.read_text(encoding="utf-8").replace("\r\n", "\n")
        head, body = raw.split("\n---\n", 1)
        meta = dict(line.split(": ", 1) for line in head.strip().splitlines())
        out.append(
            "INSERT INTO posts (slug, title, tag, summary, body, post_date, published, created_at, updated_at) VALUES "
            f"({q(f.stem)}, {q(meta['title'])}, {q(meta['tag'])}, {q(meta['summary'])}, {q(body.strip())}, "
            f"{q(meta['date'])}, 1, {NOW}, {NOW});"
        )
    return out


def tips():
    js = (ROOT / "assets" / "js" / "main.js").read_text(encoding="utf-8")
    ru_part, uz_part = js.split("  uz: {", 1)
    out = []
    for n in range(1, 7):
        def grab(part, suffix):
            m = re.search(rf'"n{n}\.{suffix}": "((?:[^"\\]|\\.)*)"', part)
            return json.loads(f'"{m.group(1)}"') if m else None
        title, body = grab(ru_part, "t"), grab(ru_part, "d")
        title_uz, body_uz = grab(uz_part, "t"), grab(uz_part, "d")
        assert title and body and title_uz and body_uz, f"нет текста для совета n{n}"
        out.append(
            "INSERT INTO tips (title, body, title_uz, body_uz, sort, published, created_at, updated_at) VALUES "
            f"({q(title)}, {q(body)}, {q(title_uz)}, {q(body_uz)}, {n * 10}, 1, {NOW}, {NOW});"
        )
    return out


PORTFOLIO = {
    "about": "Меня зовут Zenfino. Я занимаюсь кибербезопасностью и веб-разработкой. Этот сайт — мой проект: здесь я собираю статьи, разборы задач и инструменты, которыми пользуюсь сам.",
    "skills": [
        "Безопасность веб-приложений", "OWASP Top 10", "HTML", "CSS", "JavaScript",
        "Git и GitHub", "Cloudflare", "TryHackMe", "Hack The Box",
    ],
    "projects": [
        {
            "title": "CyberZen — этот сайт",
            "label": "open source",
            "desc": "Двуязычный сайт по кибербезопасности: блог, инструменты, защита заголовками и политикой CSP. Код открыт на GitHub.",
            "url": "https://github.com/Shaxbozb9k/cyber-site",
        }
    ],
}


def main():
    lines = ["-- Сгенерировано scripts/make_seed.py: начальный контент сайта.", ""]
    lines += posts() + [""] + tips() + [""]
    lines.append(
        "INSERT INTO settings (key, value, updated_at) VALUES "
        f"('portfolio', {q(json.dumps(PORTFOLIO, ensure_ascii=False))}, {NOW});"
    )
    (ROOT / "migrations" / "0004_seed_content.sql").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    print(f"seed: {len(posts())} posts, 6 tips, portfolio settings")


if __name__ == "__main__":
    main()
