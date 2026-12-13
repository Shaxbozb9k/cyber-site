// Проверка полей анкеты: общая для регистрации и редактирования профиля.
export const NAME_RE = /^[\p{L}][\p{L}\p{M} '\-.]{0,48}[\p{L}.]$|^[\p{L}]$/u;
export const PLACE_RE = /^[\p{L}\p{N}][\p{L}\p{N}\p{M} '\-.,()]{0,58}[\p{L}\p{N})]$/u;
export const tidy = (v) => (typeof v === "string" ? v.normalize("NFC").trim().replace(/\s+/g, " ") : "");

// Возвращает { error } с кодом ошибки или { person } с очищенными полями.
// optional = true: личные поля можно оставить пустыми (так у администратора). Заполненные проверяются так же строго.
export function readPerson(body, optional = false) {
  const first = tidy(body.first_name), last = tidy(body.last_name), middle = tidy(body.middle_name);
  if (!(optional && !first) && !NAME_RE.test(first)) return { error: "bad_first" };
  if (!(optional && !last) && !NAME_RE.test(last)) return { error: "bad_last" };
  if (middle && !NAME_RE.test(middle)) return { error: "bad_middle" };
  const birth = typeof body.birth_date === "string" ? body.birth_date.trim() : "";
  if (optional && !birth && !tidy(body.country) && !tidy(body.city)) {
    return { person: { first: first || null, last: last || null, middle: middle || null, birth: null, country: null, city: null } };
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth);
  if (!m) return { error: "bad_birth" };
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return { error: "bad_birth" };
  const today = new Date();
  let age = today.getUTCFullYear() - d.getUTCFullYear();
  if (today.getUTCMonth() < d.getUTCMonth() || (today.getUTCMonth() === d.getUTCMonth() && today.getUTCDate() < d.getUTCDate())) age--;
  if (age < 0 || age > 120) return { error: "bad_birth" };
  if (age < 13) return { error: "too_young" };
  const country = tidy(body.country), city = tidy(body.city);
  if (!PLACE_RE.test(country)) return { error: "bad_country" };
  if (!PLACE_RE.test(city)) return { error: "bad_city" };
  return { person: { first, last, middle: middle || null, birth, country, city } };
}

const RESERVED = new Set(["admin", "administrator", "root", "support", "cyberzen", "cyphern", "moderator", "system", "null", "undefined"]);
// Никнейм: строчные латинские буквы, цифры, точка, дефис, подчёркивание, 3-24 знака. Возвращает строку или null.
export function readUsername(v) {
  const u = typeof v === "string" ? v.trim().toLowerCase() : "";
  return /^[a-z0-9][a-z0-9_.-]{2,23}$/.test(u) && !RESERVED.has(u) ? u : null;
}
