// Кто и откуда входит: короткое имя устройства из User-Agent и примерное место из данных Cloudflare.
// User-Agent присылает клиент, верить ему нельзя: это подсказка владельцу аккаунта, а не проверка.

// [браузер, система]; чего не узнали, то null.
export function browserParts(ua) {
  const s = String(ua || "");
  return [
    /Edg(A|iOS)?\//.test(s) ? "Edge" : /OPR\/|Opera/.test(s) ? "Opera" : /Firefox\/|FxiOS\//.test(s) ? "Firefox"
      : /Chrome\/|CriOS\//.test(s) ? "Chrome" : /Safari\//.test(s) ? "Safari" : null,
    /Windows NT/.test(s) ? "Windows" : /Android/.test(s) ? "Android" : /iPhone|iPad|iPod/.test(s) ? "iOS"
      : /Mac OS X/.test(s) ? "macOS" : /Linux/.test(s) ? "Linux" : null,
  ];
}

// Приложение представляется так: CyberZen/0.4 (Android 14; Samsung SM-A515F)
const APP_UA = /^CyberZen\/[\d.]{1,12} \(Android ([\d.]{1,8}); ([\w .+-]{1,60})\)$/;

export function deviceOf(request) {
  const ua = String(request.headers.get("User-Agent") || "").slice(0, 400);
  const app = APP_UA.exec(ua);
  if (app) return `${app[2].trim()}, Android ${app[1]}`;
  return browserParts(ua).filter(Boolean).join(", ") || null;
}

// XX: страна неизвестна, T1: сеть Tor.
export function placeOf(request) {
  const cf = request.cf || {};
  const code = String(cf.country || request.headers.get("CF-IPCountry") || "").toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || code === "XX") return { country: null, city: null };
  return { country: code, city: typeof cf.city === "string" && cf.city ? cf.city.slice(0, 80) : null };
}
