// Проверка полей советов и страниц. Одни и те же правила для админки сайта и для мини-приложения:
// ошибки и пределы длины совпадают, расхождения исключены (на это есть регресс-тест).
export const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export const str = (v, min, max) => {
  if (typeof v !== "string") return null;
  const s = v.replace(CONTROL, "").trim();
  return s.length >= min && s.length <= max ? s : null;
};
export const flag = (v) => (v === true || v === 1 || v === "1" ? 1 : 0);
export const int = (v, d = 0) => (Number.isInteger(v) && Math.abs(v) < 1e6 ? v : d);

export function vTip(b) {
  const title = str(b.title, 1, 120); if (!title) return { error: "bad_title" };
  const body = str(b.body, 1, 500); if (!body) return { error: "bad_body" };
  return { vals: { title, body, sort: int(b.sort), published: flag(b.published) } };
}

// Страница без текста и адреса: только то, что меняется из мини-приложения (текст правится позже, на сайте или в редакторе).
export function vPageMeta(b) {
  const title = str(b.title, 1, 120); if (!title) return { error: "bad_title" };
  return { vals: { title, in_menu: flag(b.in_menu), sort: int(b.sort), published: flag(b.published) } };
}
