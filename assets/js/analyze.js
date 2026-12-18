// Анализ для страницы /cyphern: стойкость пароля, генератор, проверка ссылки на фишинг, разбор JWT.
// Чистые функции без DOM: всё считается локально в браузере, ничего не отправляется.
(() => {
  const COMMON = new Set([
    "password", "123456", "12345678", "123456789", "1234567890", "12345", "qwerty", "qwerty123",
    "abc123", "111111", "000000", "123123", "password1", "iloveyou", "admin", "admin123",
    "welcome", "monkey", "dragon", "letmein", "football", "1q2w3e4r", "passw0rd", "parol",
    "parol123", "qazwsx", "asdfgh", "sunshine", "master", "login",
    "correcthorsebatterystaple", "letmein123", "trustno1",
  ]);
  const KEY_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890"];

  function poolSize(pw) {
    let pool = 0;
    if (/[a-z]/.test(pw)) pool += 26;
    if (/[A-Z]/.test(pw)) pool += 26;
    if (/[0-9]/.test(pw)) pool += 10;
    if (/[^A-Za-z0-9]/.test(pw)) pool += 33;
    return pool;
  }

  // Сколько символов входит в «лёгкие» последовательности: abc, 321, qwe...
  function sequenceChars(pw) {
    const s = pw.toLowerCase();
    let total = 0, run = 1;
    const flush = () => { if (run >= 3) total += run - 1; run = 1; };
    for (let i = 1; i < s.length; i++) {
      const d = s.charCodeAt(i) - s.charCodeAt(i - 1);
      if (d === 1 || d === -1) run++; else flush();
    }
    flush();
    for (const row of KEY_ROWS) {
      const rev = [...row].reverse().join("");
      for (let i = 0; i + 3 <= s.length; i++) {
        const chunk = s.slice(i, i + 3);
        if (row.includes(chunk) || rev.includes(chunk)) total += 1;
      }
    }
    return total;
  }

  function unleet(s) {
    return s.toLowerCase().replace(/[@4]/g, "a").replace(/0/g, "o").replace(/[1!|]/g, "i")
      .replace(/\$/g, "s").replace(/3/g, "e").replace(/5/g, "s").replace(/7/g, "t");
  }

  function assess(pw) {
    const len = pw.length;
    const pool = poolSize(pw);
    const issues = [];
    const unique = new Set(pw).size;
    const effLen = unique + (len - unique) * 0.3;
    let bits = effLen * Math.log2(pool || 1);

    const seq = sequenceChars(pw);
    if (seq > 0) { bits -= seq * Math.log2(pool || 1) * 0.8; issues.push("seq"); }
    if (/(.)\1{2,}/.test(pw) || (unique / len < 0.4 && len >= 6)) issues.push("repeat");

    // Фраза из слов: считаем по словам (как diceware), а не по буквам.
    const words = pw.split(/[\s\-_.]+/).filter(Boolean);
    if (words.length >= 3 && words.every((w) => /^[A-Za-zА-Яа-яЁё]+$/.test(w))) {
      bits = Math.min(bits, Math.round(words.length * 12.9));
    }
    // Слово + цифры в конце (Tashkent2026!) — шаблон, который подбирают первым.
    if (/^[A-Za-zА-Яа-яЁё]+\d{1,4}[^A-Za-z0-9]?$/.test(pw)) { bits = Math.min(bits, 35); issues.push("pattern"); }

    const squashed = pw.toLowerCase().replace(/[\s\-_.]+/g, "");
    if (COMMON.has(squashed) || COMMON.has(unleet(squashed))) { bits = Math.min(bits, 10); issues.push("common"); }
    bits = Math.max(0, Math.round(bits));

    const level = bits < 28 ? 0 : bits < 36 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
    const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
    const tips = [];
    if (len < 14) tips.push("short");
    if (classes < 3 && len < 16) tips.push("mix");
    for (const i of issues) tips.push(i);
    if (level < 3) tips.push("phrase");
    if (!tips.length) tips.push("ok");
    return { bits, level, tips };
  }


  const SETS = {
    lower: "abcdefghijklmnopqrstuvwxyz",
    upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    digits: "0123456789",
    symbols: "!@#$%^&*()-_=+[]{};:,.?/",
  };

  // Равномерный случайный индекс без смещения (rejection sampling).
  function randInt(max) {
    const limit = Math.floor(0x100000000 / max) * max;
    const buf = new Uint32Array(1);
    let x;
    do { crypto.getRandomValues(buf); x = buf[0]; } while (x >= limit);
    return x % max;
  }

  function generate(len, kinds) {
    const pool = kinds.map((k) => SETS[k]).join("");
    for (;;) {
      let pw = "";
      for (let i = 0; i < len; i++) pw += pool[randInt(pool.length)];
      // гарантируем хотя бы один символ из каждого выбранного набора
      if (kinds.every((k) => [...SETS[k]].some((c) => pw.includes(c)))) return pw;
    }
  }


  const SHORTENERS = new Set(["bit.ly", "tinyurl.com", "t.co", "goo.gl", "is.gd", "ow.ly", "buff.ly", "cutt.ly", "rebrand.ly", "shorturl.at", "tiny.cc", "rb.gy"]);
  const BAD_TLDS = new Set(["zip", "mov", "top", "xyz", "click", "work", "gq", "tk", "ml", "cf", "ga", "icu", "cam", "rest"]);
  const SLD = new Set(["co", "com", "org", "net", "gov", "edu", "ac"]);
  const BRANDS = {
    paypal: "paypal.com", google: "google.com", apple: "apple.com", microsoft: "microsoft.com",
    amazon: "amazon.com", facebook: "facebook.com", instagram: "instagram.com", telegram: "telegram.org",
    github: "github.com", netflix: "netflix.com", whatsapp: "whatsapp.com", binance: "binance.com",
    payme: "payme.uz", uzcard: "uzcard.uz",
  };

  function analyzeUrl(input) {
    const raw = input.trim();
    if (!raw) return { error: "ph.empty" };
    if (/\s/.test(raw)) return { error: "ph.invalid" };
    const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw);
    let url;
    try { url = new URL(hasScheme ? raw : "https://" + raw); } catch (_) { return { error: "ph.invalid" }; }
    if (url.protocol !== "http:" && url.protocol !== "https:") return { error: "ph.invalid" };
    if (!url.hostname.includes(".") && !url.hostname.startsWith("[")) return { error: "ph.invalid" };

    const reasons = [];
    const add = (key, weight, vars) => reasons.push({ key, weight, vars });
    const host = url.hostname.toLowerCase();
    const labels = host.split(".");
    const tld = labels[labels.length - 1];

    if (hasScheme && url.protocol === "http:") add("ph.r.http", 1);
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[")) add("ph.r.ip", 2);
    if (url.username || url.password) add("ph.r.at", 3);
    if (labels.some((l) => l.startsWith("xn--"))) add("ph.r.puny", 2);
    if (labels.length > 4) add("ph.r.subs", 1);
    // дефисы в служебном префиксе xn-- не считаем
    const hyphens = labels.filter((l) => !l.startsWith("xn--")).join(".").split("-").length - 1;
    if (hyphens >= 3) add("ph.r.hyph", 1);
    if (raw.length > 100) add("ph.r.long", 1);
    if (SHORTENERS.has(host)) add("ph.r.short", 1);
    if (BAD_TLDS.has(tld)) add("ph.r.tld", 1);

    // имитация известного бренда
    let regIdx = labels.length - 2;
    const hasSld = labels.length >= 3 && tld.length === 2 && SLD.has(labels[regIdx]);
    if (hasSld) regIdx--;
    const registrable = labels[regIdx] || "";
    for (const [brand, official] of Object.entries(BRANDS)) {
      if (!host.includes(brand)) continue;
      if (host === official || host.endsWith("." + official)) continue;
      if (registrable === brand && (hasSld || (tld.length === 2 && !BAD_TLDS.has(tld)))) continue;
      add("ph.r.brand", 3, { brand });
      break;
    }

    if (url.port) add("ph.r.port", 1);
    if ((raw.match(/%[0-9a-f]{2}/gi) || []).length >= 3) add("ph.r.pct", 1);
    if (reasons.length && /(login|signin|verify|secure|account|update|confirm|password)/i.test(url.pathname + url.search)) {
      add("ph.r.kw", 1);
    }
    const score = reasons.reduce((s, r) => s + r.weight, 0);
    return { score, reasons };
  }


  /* ---------- JWT ---------- */
  const utf8Strict = new TextDecoder("utf-8", { fatal: true });
  const bytesFromB64 = (str) => {
    const bin = atob(str);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };
  const b64urlFix = (s) => {
    let t = s.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    while (t.length % 4) t += "=";
    return t;
  };
  function parseJwtPart(part) {
    const obj = JSON.parse(utf8Strict.decode(bytesFromB64(b64urlFix(part))));
    if (obj === null || typeof obj !== "object" || Array.isArray(obj)) throw new Error("jwt");
    return obj;
  }
  const fmtTs = (sec) => new Date(sec * 1000).toLocaleString(typeof window !== "undefined" && window.CZLang === "en" ? "en-GB" : "ru-RU");
  function jwtNotes(head, body) {
    const notes = [];
    const now = Date.now() / 1000;
    const alg = String(head.alg || "").toLowerCase();
    if (alg === "none" || !alg) notes.push("Алгоритм «none» или не указан: токен без подписи. Сервер не должен ему доверять.");
    else if (alg.startsWith("hs")) notes.push(`Алгоритм ${head.alg}: подпись делается общим секретом. Если секрет короткий, его подбирают по перехваченному токену.`);
    else notes.push(`Алгоритм ${head.alg}: подпись делается закрытым ключом.`);
    if (typeof body.exp === "number") {
      notes.push(body.exp < now ? `Срок действия истёк: ${fmtTs(body.exp)}.` : `Действует до ${fmtTs(body.exp)}.`);
    } else {
      notes.push("Поля exp нет: у токена не указан срок действия.");
    }
    if (typeof body.nbf === "number" && body.nbf > now) notes.push(`Токен ещё не действует: начало ${fmtTs(body.nbf)}.`);
    if (typeof body.iat === "number") notes.push(`Выпущен ${fmtTs(body.iat)}.`);
    return notes;
  }
  function parseJwt(raw) {
    const parts = raw.trim().split(".");
    if (parts.length !== 3) throw new Error("jwt");
    const head = parseJwtPart(parts[0]);
    const body = parseJwtPart(parts[1]);
    return { head, body, sig: parts[2], notes: jwtNotes(head, body) };
  }

  window.CZAnalyze = { assess, generate, analyzeUrl, parseJwt };
})();
