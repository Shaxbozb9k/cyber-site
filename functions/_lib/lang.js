// Язык посетителя: cookie cz_lang, по умолчанию английский. Русский — исходный, остальные — необязательные колонки *_en, *_uz.
export function langOf(request) {
  const m = /(?:^|;\s*)cz_lang=(en|ru|uz)\b/.exec(request.headers.get("Cookie") || "");
  return m ? m[1] : "en";
}

// Перевод поля, а если его нет — русский оригинал.
export const pick = (row, field, lang) => (lang !== "ru" && row[`${field}_${lang}`]) || row[field];
