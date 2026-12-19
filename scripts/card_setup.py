"""Запись номеров карт в секреты Cloudflare. Пустой ввод пропускает карту.

Запуск из корня проекта:  python scripts/card_setup.py
Вводи только номер карты и имя владельца. CVV, срок действия и коды из SMS не нужны никогда.
"""
import shutil
import subprocess
import sys

PROJECT = "cyber-site"


def put(name, value):
    npx = shutil.which("npx")
    if not npx:
        sys.exit("Не найден npx.")
    if subprocess.run([npx, "wrangler", "pages", "secret", "put", name, "--project-name", PROJECT], input=value, text=True).returncode:
        sys.exit(f"Секрет {name} не записан.")


def main():
    for name, label in (("CARD_HUMO", "Номер карты Humo"), ("CARD_VISA", "Номер карты Visa")):
        number = input(f"{label}: ").replace(" ", "")
        if not number:
            continue
        if not (number.isdigit() and len(number) == 16):
            sys.exit("Нужны ровно 16 цифр.")
        put(name, " ".join(number[i:i + 4] for i in range(0, 16, 4)))
    owner = input("Имя владельца карты, как его увидит плательщик: ").strip()
    if owner:
        put("CARD_NAME", owner)
    print("Готово. Теперь нужен новый деплой.")


if __name__ == "__main__":
    main()
