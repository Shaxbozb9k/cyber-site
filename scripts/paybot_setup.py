"""Подключение платёжного бота: два секрета в Cloudflare и webhook. Токен вводится вручную и нигде не сохраняется.

Запуск из корня проекта:  python scripts/paybot_setup.py
После него нужен новый деплой: секреты действуют только с него.
"""
import getpass
import json
import secrets
import shutil
import subprocess
import sys
import urllib.parse
import urllib.request

PROJECT = "cyber-site"
HOOK = "https://cyberzen.uz/api/paybot"


def call(token, method, **params):
    data = urllib.parse.urlencode(params).encode() if params else None
    try:
        with urllib.request.urlopen(f"https://api.telegram.org/bot{token}/{method}", data=data, timeout=20) as r:
            return json.load(r)
    except Exception as e:  # текст ошибки не должен содержать адрес с токеном
        sys.exit(f"Telegram не принял запрос {method}: {type(e).__name__}. Проверь токен и сеть.")


def put(name, value):
    npx = shutil.which("npx")
    if not npx:
        sys.exit("Не найден npx.")
    r = subprocess.run([npx, "wrangler", "pages", "secret", "put", name, "--project-name", PROJECT], input=value, text=True)
    if r.returncode:
        sys.exit(f"Секрет {name} не записан.")


def main():
    token = getpass.getpass("Токен платёжного бота (не виден при вводе): ").strip()
    bot = call(token, "getMe").get("result", {})
    if input(f"Бот @{bot.get('username')}. Это отдельный бот для оплаты? (yes/no): ").strip().lower() != "yes":
        sys.exit("Отменено.")
    secret = secrets.token_urlsafe(32)
    put("PAY_BOT_TOKEN", token)
    put("PAY_WEBHOOK_SECRET", secret)
    res = call(token, "setWebhook", url=HOOK, secret_token=secret, allowed_updates=json.dumps(["message", "pre_checkout_query", "callback_query"]))
    print("Webhook:", "установлен" if res.get("ok") else res.get("description"))
    print("Готово. Теперь нужен новый деплой.")


if __name__ == "__main__":
    main()
