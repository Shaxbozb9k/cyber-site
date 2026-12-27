// Декодер: вводишь строку, число, дату или цвет, а страница сразу показывает результат во всех схемах.
// Всё считается в браузере, на сервер ничего не уходит. Результаты выводятся через textContent.
(() => {
  const $ = (id) => document.getElementById(id);
  const input = $("d-in"), box = $("d-results");
  if (!input || !box) return;
  const H = window.CZHash;
  const U8 = new TextEncoder();
  const MAX = 20000;
  const R = (label, value, extra) => ({ label, value, ...extra });
  const safe = (fn) => { try { return fn(); } catch (_) { return null; } };

  /* ---------- Кодировки символов ---------- */
  const revCache = {};
  function reverseMap(cs) {
    if (revCache[cs]) return revCache[cs];
    const m = new Map();
    const d = new TextDecoder(cs);
    for (let i = 0; i < 256; i++) {
      const s = d.decode(Uint8Array.of(i));
      if (s !== "\uFFFD" && !m.has(s)) m.set(s, i);
    }
    return (revCache[cs] = m);
  }
  function toBytes(s, cs) {
    if (cs === "utf-8") return U8.encode(s);
    if (cs === "utf-16le") {
      const b = new Uint8Array(s.length * 2);
      for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); b[i * 2] = c & 255; b[i * 2 + 1] = c >> 8; }
      return b;
    }
    const m = reverseMap(cs);
    const out = [];
    for (const ch of s) { const v = m.get(ch); if (v === undefined) return null; out.push(v); }
    return Uint8Array.from(out);
  }
  const fromBytes = (b, cs) => safe(() => new TextDecoder(cs, { fatal: true }).decode(b));
  // Похоже ли на нормальный текст: без управляющих символов и знака замены.
  const sane = (s) => s !== null && s !== undefined && s.length > 0 && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFD]/.test(s);

  // Схема по байтам: кодирует байты текста и пробует раскодировать ввод обратно в текст.
  function byteScheme(id, name, encodeBytes, decodeToBytes) {
    return {
      id, name, cat: "str",
      run(text, c) {
        const rows = [];
        const b = c.bytes(text);
        if (b && b.length) { const e = safe(() => encodeBytes(b)); if (e) rows.push(R("Закодировать →", e)); }
        const db = safe(() => decodeToBytes(text));
        if (db && db.length) {
          const s = fromBytes(db, c.cs);
          if (sane(s) && s !== text) rows.push(R("← Раскодировать", s));
        }
        return rows;
      },
    };
  }

  const hexOf = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join(" ");
  const binStr = (bytes) => { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return s; };
  const b64 = (bytes) => btoa(binStr(bytes));
  const unb64 = (s) => { const bin = atob(s); const o = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i); return o; };

  /* ---------- Base32 ---------- */
  const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  function base32enc(b) {
    let bits = 0, val = 0, out = "";
    for (const x of b) {
      val = (val << 8) | x; bits += 8;
      while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; }
      val &= (1 << bits) - 1;
    }
    if (bits > 0) out += B32[(val << (5 - bits)) & 31];
    while (out.length % 8) out += "=";
    return out;
  }
  function base32dec(t) {
    const s = t.replace(/\s+/g, "").toUpperCase().replace(/=+$/, "");
    if (!s || /[^A-Z2-7]/.test(s)) return null;
    let bits = 0, val = 0; const out = [];
    for (const ch of s) {
      val = (val << 5) | B32.indexOf(ch); bits += 5;
      if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; val &= (1 << bits) - 1; }
    }
    return Uint8Array.from(out);
  }

  /* ---------- Base45 (RFC 9285) ---------- */
  const B45 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
  function base45enc(b) {
    let out = "";
    for (let i = 0; i < b.length; i += 2) {
      if (i + 1 < b.length) {
        const n = b[i] * 256 + b[i + 1];
        out += B45[n % 45] + B45[Math.floor(n / 45) % 45] + B45[Math.floor(n / 2025)];
      } else {
        out += B45[b[i] % 45] + B45[Math.floor(b[i] / 45)];
      }
    }
    return out;
  }
  function base45dec(s) {
    if (!s || [...s].some((c) => !B45.includes(c))) return null;
    const out = [];
    for (let i = 0; i < s.length; i += 3) {
      const left = s.length - i;
      if (left === 1) return null;
      const c = B45.indexOf(s[i]), d = B45.indexOf(s[i + 1]);
      if (left >= 3) {
        const n = c + d * 45 + B45.indexOf(s[i + 2]) * 2025;
        if (n > 65535) return null;
        out.push(n >> 8, n & 255);
      } else {
        const n = c + d * 45;
        if (n > 255) return null;
        out.push(n);
      }
    }
    return Uint8Array.from(out);
  }

  /* ---------- Ascii85 ---------- */
  function ascii85enc(b) {
    let out = "";
    for (let i = 0; i < b.length; i += 4) {
      const n = Math.min(4, b.length - i);
      let v = 0;
      for (let j = 0; j < 4; j++) v = v * 256 + (j < n ? b[i + j] : 0);
      if (v === 0 && n === 4) { out += "z"; continue; }
      let s = "";
      for (let k = 0; k < 5; k++) { s = String.fromCharCode(33 + (v % 85)) + s; v = Math.floor(v / 85); }
      out += n === 4 ? s : s.slice(0, n + 1);
    }
    return out;
  }
  function ascii85dec(t) {
    let s = t.trim();
    if (s.startsWith("<~")) s = s.slice(2);
    if (s.endsWith("~>")) s = s.slice(0, -2);
    s = s.replace(/\s+/g, "");
    if (!s) return null;
    const out = [];
    let grp = [];
    const push4 = (v, n) => { out.push(...[v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255].slice(0, n)); };
    for (const ch of s) {
      if (ch === "z") { if (grp.length) return null; out.push(0, 0, 0, 0); continue; }
      const c = ch.charCodeAt(0);
      if (c < 33 || c > 117) return null;
      grp.push(c - 33);
      if (grp.length === 5) {
        let v = 0; for (const g of grp) v = v * 85 + g;
        if (v > 0xFFFFFFFF) return null;
        push4(v, 4); grp = [];
      }
    }
    if (grp.length) {
      if (grp.length === 1) return null;
      const n = grp.length;
      while (grp.length < 5) grp.push(84);
      let v = 0; for (const g of grp) v = v * 85 + g;
      if (v > 0xFFFFFFFF) return null;
      push4(v, n - 1);
    }
    return Uint8Array.from(out);
  }

  /* ---------- Quoted-printable ---------- */
  function qpEnc(b) {
    let out = "";
    for (const x of b) {
      if (x === 10 || x === 13 || x === 9 || x === 32 || (x >= 33 && x <= 126 && x !== 61)) out += String.fromCharCode(x);
      else out += "=" + x.toString(16).toUpperCase().padStart(2, "0");
    }
    return out;
  }
  function qpDec(t) {
    if (!/=[0-9A-Fa-f]{2}|=\r?\n/.test(t)) return null;
    const s = t.replace(/=\r?\n/g, "");
    const out = [];
    for (let i = 0; i < s.length; i++) {
      if (s[i] === "=") {
        const h = s.slice(i + 1, i + 3);
        if (!/^[0-9A-Fa-f]{2}$/.test(h)) return null;
        out.push(parseInt(h, 16)); i += 2;
      } else {
        const c = s.charCodeAt(i);
        if (c > 127) return null;
        out.push(c);
      }
    }
    return Uint8Array.from(out);
  }

  /* ---------- Punycode (RFC 3492) ---------- */
  const PB = 36, TMIN = 1, TMAX = 26, SKEW = 38, DAMP = 700;
  const pAdapt = (delta, num, first) => {
    delta = first ? Math.floor(delta / DAMP) : delta >> 1;
    delta += Math.floor(delta / num);
    let k = 0;
    while (delta > (((PB - TMIN) * TMAX) >> 1)) { delta = Math.floor(delta / (PB - TMIN)); k += PB; }
    return k + Math.floor(((PB - TMIN + 1) * delta) / (delta + SKEW));
  };
  const pDigit = (d) => String.fromCharCode(d < 26 ? d + 97 : d + 22);
  function punyEncode(str) {
    const cps = [...str].map((c) => c.codePointAt(0));
    let n = 128, delta = 0, bias = 72;
    let out = cps.filter((c) => c < 128).map((c) => String.fromCharCode(c)).join("");
    const b = out.length;
    let h = b;
    if (b) out += "-";
    while (h < cps.length) {
      let m = Infinity;
      for (const c of cps) if (c >= n && c < m) m = c;
      delta += (m - n) * (h + 1); n = m;
      for (const c of cps) {
        if (c < n) delta++;
        if (c === n) {
          let q = delta;
          for (let k = PB; ; k += PB) {
            const t = k <= bias ? TMIN : k >= bias + TMAX ? TMAX : k - bias;
            if (q < t) break;
            out += pDigit(t + ((q - t) % (PB - t)));
            q = Math.floor((q - t) / (PB - t));
          }
          out += pDigit(q);
          bias = pAdapt(delta, h + 1, h === b);
          delta = 0; h++;
        }
      }
      delta++; n++;
    }
    return out;
  }
  function punyDecode(input) {
    const out = [];
    let basic = input.lastIndexOf("-");
    if (basic < 0) basic = 0;
    for (let j = 0; j < basic; j++) { if (input.charCodeAt(j) >= 128) throw new Error("p"); out.push(input.charCodeAt(j)); }
    let n = 128, i = 0, bias = 72;
    for (let idx = basic > 0 ? basic + 1 : 0; idx < input.length;) {
      const oldi = i;
      for (let w = 1, k = PB; ; k += PB) {
        if (idx >= input.length) throw new Error("p");
        const cc = input.charCodeAt(idx++);
        let dg;
        if (cc >= 48 && cc <= 57) dg = cc - 22;
        else if (cc >= 65 && cc <= 90) dg = cc - 65;
        else if (cc >= 97 && cc <= 122) dg = cc - 97;
        else throw new Error("p");
        i += dg * w;
        const t = k <= bias ? TMIN : k >= bias + TMAX ? TMAX : k - bias;
        if (dg < t) break;
        w *= PB - t;
      }
      const len = out.length + 1;
      bias = pAdapt(i - oldi, len, oldi === 0);
      n += Math.floor(i / len); i %= len;
      out.splice(i++, 0, n);
    }
    return String.fromCodePoint(...out);
  }
  const labels = (s, fn) => { let changed = false; const r = s.split(".").map((l) => { const x = fn(l); if (x !== l) changed = true; return x; }).join("."); return changed ? r : null; };

  /* ---------- Морзе ---------- */
  const MORSE_LAT = {
    A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....", I: "..", J: ".---", K: "-.-", L: ".-..", M: "--",
    N: "-.", O: "---", P: ".--.", Q: "--.-", R: ".-.", S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-", Y: "-.--", Z: "--..",
  };
  const MORSE_CYR = {
    "А": ".-", "Б": "-...", "В": ".--", "Г": "--.", "Д": "-..", "Е": ".", "Ж": "...-", "З": "--..", "И": "..", "Й": ".---", "К": "-.-",
    "Л": ".-..", "М": "--", "Н": "-.", "О": "---", "П": ".--.", "Р": ".-.", "С": "...", "Т": "-", "У": "..-", "Ф": "..-.", "Х": "....",
    "Ц": "-.-.", "Ч": "---.", "Ш": "----", "Щ": "--.-", "Ъ": "--.--", "Ы": "-.--", "Ь": "-..-", "Э": "..-..", "Ю": "..--", "Я": ".-.-",
  };
  const MORSE_COMMON = {
    "0": "-----", "1": ".----", "2": "..---", "3": "...--", "4": "....-", "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.",
    ".": ".-.-.-", ",": "--..--", "?": "..--..", "!": "-.-.--", "/": "-..-.", ":": "---...", ";": "-.-.-.", "=": "-...-", "+": ".-.-.", "-": "-....-", "@": ".--.-.",
  };
  function morseScheme(id, name, letters) {
    const table = { ...letters, ...MORSE_COMMON };
    const rev = new Map(Object.entries(table).map(([k, v]) => [v, k]));
    return {
      id, name, cat: "str",
      run(text) {
        const rows = [];
        const norm = text.replace(/[–—]/g, "-").replace(/[·•]/g, ".");
        if (/^[.\-/|\s]+$/.test(norm) && /[.-]/.test(norm)) {
          const words = norm.trim().split(/\s*[/|]\s*|\s{3,}/);
          const dec = words.map((w) => w.split(/\s+/).filter(Boolean).map((t) => rev.get(t)));
          if (dec.every((w) => w.every((c) => c !== undefined))) return [R("← Раскодировать", dec.map((w) => w.join("")).join(" "))];
        }
        const up = text.toUpperCase().replace(/Ё/g, "Е");
        if (/\S/.test(up) && [...up].every((c) => /\s/.test(c) || table[c])) {
          rows.push(R("Закодировать →", up.trim().split(/\s+/).map((w) => [...w].map((c) => table[c]).join(" ")).join(" / ")));
        }
        return rows;
      },
    };
  }

  /* ---------- Шифры ---------- */
  const LAT = "abcdefghijklmnopqrstuvwxyz";
  const CYR = "абвгдеёжзийклмнопрстуфхцчшщъыьэюя";
  function mapLetters(text, fn) {
    return [...text].map((ch) => {
      const low = ch.toLowerCase();
      if (low.length !== 1) return ch;
      for (const alpha of [LAT, CYR]) {
        const i = alpha.indexOf(low);
        if (i >= 0) { const o = alpha[fn(i, alpha.length)]; return ch === low ? o : o.toUpperCase(); }
      }
      return ch;
    }).join("");
  }
  const caesar = (text, n) => mapLetters(text, (i, L) => (((i + n) % L) + L) % L);
  const hasLetters = (t) => /[A-Za-zА-Яа-яЁё]/.test(t);

  /* ---------- Числа, даты, цвета ---------- */
  const ROMAN = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  const toRoman = (n) => { let r = ""; for (const [v, s] of ROMAN) while (n >= v) { r += s; n -= v; } return r; };
  const fromRoman = (s) => { let n = 0, i = 0; for (const [v, r] of ROMAN) while (s.startsWith(r, i)) { n += v; i += r.length; } return i === s.length ? n : null; };

  function parseInteger(t) {
    const s = t.trim().replace(/[_\s]/g, "");
    if (!s || s.length > 60) return null;
    try {
      if (/^-?\d+$/.test(s)) return BigInt(s);
      if (/^0x[0-9a-f]+$/i.test(s) || /^0b[01]+$/i.test(s) || /^0o[0-7]+$/i.test(s)) return BigInt(s);
    } catch (_) { /* не число */ }
    return null;
  }

  const p2 = (n) => String(n).padStart(2, "0");
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function dateRows(d) {
    const off = -d.getTimezoneOffset();
    const sign = off >= 0 ? "+" : "-";
    const oh = p2(Math.floor(Math.abs(off) / 60)), om = p2(Math.abs(off) % 60);
    const local = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}${sign}${oh}:${om}`;
    const u = d;
    const tz = safe(() => Intl.DateTimeFormat().resolvedOptions().timeZone) || "местное";
    return [
      R("UNIX-время, секунды", String(Math.floor(d.getTime() / 1000))),
      R("UNIX-время, миллисекунды", String(d.getTime())),
      R("ISO 8601 (UTC)", d.toISOString()),
      R(`W3C-DTF (${tz})`, local),
      R("RFC 2822 (UTC)", `${DOW[u.getUTCDay()]}, ${p2(u.getUTCDate())} ${MON[u.getUTCMonth()]} ${u.getUTCFullYear()} ${p2(u.getUTCHours())}:${p2(u.getUTCMinutes())}:${p2(u.getUTCSeconds())} +0000`),
      R("ctime (UTC)", `${DOW[u.getUTCDay()]} ${MON[u.getUTCMonth()]} ${String(u.getUTCDate()).padStart(2, " ")} ${p2(u.getUTCHours())}:${p2(u.getUTCMinutes())}:${p2(u.getUTCSeconds())} ${u.getUTCFullYear()}`),
      R(`Местное время (${tz})`, d.toLocaleString(typeof window !== "undefined" && window.CZLang === "en" ? "en-GB" : "ru-RU", { dateStyle: typeof window !== "undefined" && window.CZLang === "uz" ? "short" : "full", timeStyle: "medium" })),
    ];
  }

  let colorCtx = null;
  function parseColor(t) {
    let s = t.trim();
    if (!s || s.length > 40) return null;
    if (/^[0-9a-f]{6}$/i.test(s)) s = "#" + s;
    colorCtx = colorCtx || document.createElement("canvas").getContext("2d");
    colorCtx.fillStyle = "#000000"; colorCtx.fillStyle = s; const a = colorCtx.fillStyle;
    colorCtx.fillStyle = "#ffffff"; colorCtx.fillStyle = s; const b = colorCtx.fillStyle;
    if (a !== b) return null;
    const m = a.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i) || a.match(/^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (!m) return null;
    const hexForm = a.startsWith("#");
    return hexForm ? { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16), a: 1 }
      : { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  }
  function colorRows({ r, g, b, a }) {
    const rr = r / 255, gg = g / 255, bb = b / 255;
    const mx = Math.max(rr, gg, bb), mn = Math.min(rr, gg, bb), d = mx - mn;
    let h = 0;
    if (d) h = mx === rr ? ((gg - bb) / d) % 6 : mx === gg ? (bb - rr) / d + 2 : (rr - gg) / d + 4;
    h = Math.round(((h * 60) + 360) % 360) % 360;
    const l = (mx + mn) / 2;
    const sat = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    const k = 1 - mx;
    const cmyk = k === 1 ? [0, 0, 0, 100] : [(1 - rr - k) / (1 - k), (1 - gg - k) / (1 - k), (1 - bb - k) / (1 - k), k].map((v) => Math.round(v * 100));
    const pc = (v) => Math.round(v * 100);
    const hex = "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
    const rows = [
      R("HEX", hex, { swatch: hex }),
      R("RGB", `rgb(${r}, ${g}, ${b})`),
      R("HSL", `hsl(${h}, ${pc(sat)}%, ${pc(l)}%)`),
      R("HWB", `hwb(${h} ${pc(mn)}% ${pc(1 - mx)}%)`),
      R("CMYK", `cmyk(${cmyk[0]}%, ${cmyk[1]}%, ${cmyk[2]}%, ${cmyk[3]}%)`),
    ];
    if (a < 1) rows.splice(2, 0, R("RGBA", `rgba(${r}, ${g}, ${b}, ${a})`));
    return rows;
  }

  /* ---------- Список схем ---------- */
  const words = (t) => t.replace(/([a-zа-яё0-9])([A-ZА-ЯЁ])/g, "$1 $2").split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => w.toLowerCase());
  const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
  const rot13 = (text) => text.replace(/[a-z]/gi, (ch) => { const b = ch <= "Z" ? 65 : 97; return String.fromCharCode(((ch.charCodeAt(0) - b + 13) % 26) + b); });

  const SCHEMES = [
    byteScheme("binary", "Двоичная строка", (b) => [...b].map((x) => x.toString(2).padStart(8, "0")).join(" "), (t) => {
      const s = t.replace(/\s+/g, "");
      if (!s || s.length % 8 || /[^01]/.test(s)) return null;
      return Uint8Array.from(s.match(/.{8}/g).map((x) => parseInt(x, 2)));
    }),
    byteScheme("hex", "Шестнадцатеричная строка", hexOf, (t) => {
      const h = t.replace(/0x|\\x/gi, "").replace(/[\s,:;-]+/g, "");
      if (!h || h.length % 2 || /[^0-9a-f]/i.test(h)) return null;
      return Uint8Array.from(h.match(/.{2}/g).map((x) => parseInt(x, 16)));
    }),
    {
      id: "html", name: "HTML-экранирование", cat: "str",
      run(text) {
        const rows = [];
        const e = text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
        if (e !== text) rows.push(R("Закодировать →", e));
        if (/&(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);/i.test(text)) {
          const ta = document.createElement("textarea"); // разбирает сущности и не выполняет разметку
          ta.innerHTML = text;
          if (ta.value !== text) rows.push(R("← Раскодировать", ta.value));
        }
        return rows;
      },
    },
    {
      id: "url", name: "URL-кодирование", cat: "str",
      run(text, c) {
        const rows = [];
        const b = c.bytes(text);
        const encoded = /%[0-9a-f]{2}/i.test(text);
        if (b && !encoded) {
          const e = [...b].map((x) => (/[A-Za-z0-9\-_.~]/.test(String.fromCharCode(x)) ? String.fromCharCode(x) : "%" + x.toString(16).toUpperCase().padStart(2, "0"))).join("");
          if (e !== text) rows.push(R("Закодировать →", e));
        }
        if (encoded) {
          const out = [];
          let ok = true;
          for (let i = 0; i < text.length && ok; i++) {
            if (text[i] === "%") {
              const h = text.slice(i + 1, i + 3);
              if (/^[0-9a-f]{2}$/i.test(h)) { out.push(parseInt(h, 16)); i += 2; } else ok = false;
            } else out.push(...U8.encode(text[i]));
          }
          if (ok) { const d = fromBytes(Uint8Array.from(out), c.cs); if (sane(d) && d !== text) rows.push(R("← Раскодировать", d)); }
        }
        return rows;
      },
    },
    {
      id: "punycode", name: "Punycode (IDN-домены)", cat: "str",
      run(text) {
        const rows = [];
        const t = text.trim();
        if (!t || /\s/.test(t)) return rows;
        const e = safe(() => labels(t, (l) => (/[^\x00-\x7F]/.test(l) ? "xn--" + punyEncode(l) : l)));
        if (e) rows.push(R("Закодировать →", e));
        const d = safe(() => labels(t, (l) => (/^xn--/i.test(l) ? punyDecode(l.slice(4)) : l)));
        if (d) rows.push(R("← Раскодировать", d));
        return rows;
      },
    },
    byteScheme("base32", "Base32", base32enc, base32dec),
    byteScheme("base45", "Base45", base45enc, base45dec),
    byteScheme("base64", "Base64", b64, (t) => {
      const s = t.replace(/\s+/g, "").replace(/=+$/, "");
      if (!s || /[^A-Za-z0-9+/]/.test(s) || s.length % 4 === 1) return null;
      return unb64(s.padEnd(Math.ceil(s.length / 4) * 4, "="));
    }),
    byteScheme("base64url", "Base64 URL-safe", (b) => b64(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), (t) => {
      const s = t.replace(/\s+/g, "");
      if (!s || /[^A-Za-z0-9_-]/.test(s) || s.length % 4 === 1) return null;
      return unb64(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "="));
    }),
    byteScheme("ascii85", "Ascii85", ascii85enc, ascii85dec),
    byteScheme("qp", "Quoted-printable", qpEnc, qpDec),
    {
      id: "unicode", name: "Unicode-экранирование (\\uXXXX)", cat: "str",
      run(text) {
        const rows = [];
        const e = [...text].map((ch) => {
          const cp = ch.codePointAt(0);
          if (cp < 128) return ch;
          const units = ch.length === 2 ? [ch.charCodeAt(0), ch.charCodeAt(1)] : [cp];
          return units.map((u) => "\\u" + u.toString(16).toUpperCase().padStart(4, "0")).join("");
        }).join("");
        if (e !== text) rows.push(R("Закодировать →", e));
        if (/\\u\{?[0-9a-f]/i.test(text)) {
          const d = safe(() => text.replace(/\\u\{([0-9a-f]{1,6})\}|\\u([0-9a-f]{4})/gi, (m, a, b) => {
            const cp = parseInt(a || b, 16);
            if (cp > 0x10FFFF) throw new Error("u");
            return String.fromCodePoint(cp);
          }));
          if (d && d !== text) rows.push(R("← Раскодировать", d));
        }
        return rows;
      },
    },
    {
      id: "literal", name: "Строковый литерал (\\n, \\t, \\\")", cat: "str",
      run(text) {
        const rows = [];
        const e = text.replace(/[\\"\n\r\t\b\f\v\u0000-\u001F]/g, (c) => ({ "\\": "\\\\", '"': '\\"', "\n": "\\n", "\r": "\\r", "\t": "\\t", "\b": "\\b", "\f": "\\f", "\v": "\\v" }[c] || "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")));
        if (e !== text) rows.push(R("Закодировать →", e));
        if (/\\[nrtbfv0'"\\xu]/.test(text)) {
          const d = safe(() => text.replace(/\\(?:u\{([0-9a-f]{1,6})\}|u([0-9a-f]{4})|x([0-9a-f]{2})|([nrtbfv0'"\\]))/gi, (m, a, b, c2, d2) => {
            if (d2) return { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v", 0: "\0", "'": "'", '"': '"', "\\": "\\" }[d2];
            return String.fromCodePoint(parseInt(a || b || c2, 16));
          }));
          if (d && d !== text) rows.push(R("← Раскодировать", d));
        }
        return rows;
      },
    },
    morseScheme("morse-lat", "Морзе, латиница", MORSE_LAT),
    morseScheme("morse-cyr", "Морзе, кириллица", MORSE_CYR),
    {
      id: "mojibake", name: "Кракозябры (исправление кодировки)", cat: "str",
      run(text) {
        const rows = [];
        if (!/[^\x00-\x7F]/.test(text)) return rows;
        for (const [cs, label] of [["windows-1251", "Windows-1251"], ["koi8-r", "KOI8-R"], ["ibm866", "CP866"], ["windows-1252", "Windows-1252"]]) {
          const b = toBytes(text, cs);
          const s = b && fromBytes(b, "utf-8");
          if (sane(s) && s !== text) rows.push(R(`Это UTF-8, прочитанный как ${label}`, s));
        }
        return rows;
      },
    },

    ...[["md5", "MD5"], ["sha1", "SHA-1"], ["sha256", "SHA-256"], ["sha384", "SHA-384"], ["sha512", "SHA-512"], ["crc32", "CRC32"]].map(([id, name]) => ({
      id, name, cat: "str", sym: true, // sym: обратного пути нет, «проверить обратно» и авто-декодер их пропускают
      async run(text, c) {
        const b = c.bytes(text);
        if (!b) return [];
        if (id === "md5") return [R("Закодировать →", H.md5(b))];
        if (id === "crc32") return [R("Закодировать →", H.crc32(b))];
        if (!(window.crypto && crypto.subtle)) return [];
        return [R("Закодировать →", H.hex(new Uint8Array(await crypto.subtle.digest(name, b))))];
      },
    })),
    { id: "rot13", name: "ROT13 (кодирует и раскодирует)", cat: "str", sym: true, run: (text) => (/[A-Za-z]/.test(text) ? [R("Результат", rot13(text))] : []) },
    { id: "rot18", name: "ROT18 (кодирует и раскодирует)", cat: "str", sym: true, run: (text) => (/[A-Za-z0-9]/.test(text) ? [R("Результат", rot13(text).replace(/[0-9]/g, (d) => String((Number(d) + 5) % 10)))] : []) },
    { id: "rot47", name: "ROT47 (кодирует и раскодирует)", cat: "str", sym: true, run: (text) => (/[!-~]/.test(text) ? [R("Результат", text.replace(/[!-~]/g, (ch) => String.fromCharCode(33 + ((ch.charCodeAt(0) - 33 + 47) % 94))))] : []) },
  ];

  /* ---------- Новые движки: авто-декодер, конвертер, шифры, хеши ---------- */
  const COMMON_LAT = "etaoinshrdlu", COMMON_CYR = "оеаинтсрвлкм";
  // Насколько текст похож на настоящий язык: доля частых букв среди всех букв (0..1).
  function langScore(text) {
    const letters = [...text.toLowerCase()].filter((c) => /[a-zа-яё]/.test(c));
    if (letters.length < 4) return 0;
    const cyr = letters.filter((c) => /[а-яё]/.test(c)).length > letters.length / 2;
    const set = cyr ? COMMON_CYR : COMMON_LAT;
    return letters.filter((c) => set.includes(c)).length / letters.length;
  }
  function bestCaesar(text) {
    let best = null;
    for (let n = 1; n < 33; n++) {
      const v = caesar(text, n); const sc = langScore(v);
      if (!best || sc > best.sc) best = { n, v, sc };
    }
    return best;
  }
  const shortName = (n) => n.replace(/\s*\(.*\)\s*$/, "");

  const DECODERS = () => SCHEMES.filter((s) => !s.sym);
  async function autoDecode(text, ctx) {
    const found = [];
    const seen = new Set([text]);
    let budget = 60;
    async function walk(cur, chain, depth) {
      if (budget-- <= 0) return;
      const next = [];
      for (const s of DECODERS()) {
        let rows = [];
        try { rows = ((await s.run(cur, ctx)) || []).filter(wanted.dec); } catch (_) { rows = []; }
        for (const r of rows) if (r.value && !seen.has(r.value) && !next.some((x) => x.value === r.value)) next.push({ name: shortName(s.name), value: r.value });
      }
      if (!next.length && langScore(cur) < 0.55) {
        // Кодирования больше нет. Пробуем простые шифры, если текст после них становится похож на язык.
        const base = langScore(cur);
        const r13 = rot13(cur), at = mapLetters(cur, (i, L) => L - 1 - i), bc = bestCaesar(cur);
        for (const c of [{ name: "ROT13", value: r13 }, { name: "Атбаш", value: at }, { name: `Цезарь, сдвиг ${bc.n}`, value: bc.v }]) {
          const sc = langScore(c.value);
          if (sc >= 0.55 && sc - base >= 0.15 && !seen.has(c.value)) { next.push(c); break; }
        }
      }
      if (!next.length || depth >= 4) { if (chain.length) found.push({ chain, value: cur }); return; }
      for (const n of next.slice(0, 4)) { seen.add(n.value); await walk(n.value, [...chain, n.name], depth + 1); }
    }
    await walk(text, [], 0);
    return found.slice(0, 12).map((f) => ({ label: f.chain.join(" → "), value: f.value }));
  }

  function convRows(text) {
    const rows = [];
    const n = parseInteger(text);
    if (n !== null) {
      const neg = n < 0n, a = neg ? -n : n, sg = neg ? "-" : "";
      rows.push(R("Десятичное", n.toString()), R("Двоичное", sg + "0b" + a.toString(2)), R("Восьмеричное", sg + "0o" + a.toString(8)),
        R("Шестнадцатеричное", sg + "0x" + a.toString(16).toUpperCase()), R("По основанию 36", sg + a.toString(36)));
      if (n >= 1n && n <= 3999n) rows.push(R("Римское", toRoman(Number(n))));
      if (n >= 32n && n <= 0x10FFFFn && !(n >= 127n && n < 160n) && !(n >= 0xD800n && n <= 0xDFFFn)) rows.push(R("Символ с таким кодом", String.fromCodePoint(Number(n))));
    }
    const rom = text.trim().toUpperCase();
    if (/^[IVXLCDM]+$/.test(rom)) { const v = fromRoman(rom); if (v !== null && toRoman(v) === rom) rows.push(R("Римское в десятичное", String(v))); }
    if ([...text].length === 1 && n === null) rows.push(R("Код символа", `${text.codePointAt(0)} (U+${text.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")})`));
    const tt = text.trim();
    let d = null;
    if (/^-?\d{9,14}$/.test(tt)) { const v = Number(tt); d = new Date(Math.abs(v) < 1e11 ? v * 1000 : v); }
    else if (tt.length <= 60 && /\d{4}/.test(tt) && /[-/:., T]/.test(tt) && !/^[\d\s]+$/.test(tt)) d = new Date(tt);
    if (d && !Number.isNaN(d.getTime())) rows.push(...dateRows(d));
    const c = parseColor(text);
    if (c) rows.push(...colorRows(c));
    return rows;
  }

  function railDecrypt(s, n) {
    const pat = []; let r = 0, d = 1;
    for (let i = 0; i < s.length; i++) { pat.push(r); if (r === 0) d = 1; else if (r === n - 1) d = -1; r += d; }
    const order = [...pat.keys()].sort((x, y) => pat[x] - pat[y] || x - y);
    const out = new Array(s.length);
    order.forEach((pos, k) => { out[pos] = s[k]; });
    return out.join("");
  }
  function vigenere(text, key, sign) {
    const ks = {};
    for (const alpha of [LAT, CYR]) ks[alpha] = [...key.toLowerCase()].filter((c) => alpha.includes(c)).map((c) => alpha.indexOf(c));
    const pos = { [LAT]: 0, [CYR]: 0 };
    return [...text].map((ch) => {
      const low = ch.toLowerCase();
      for (const alpha of [LAT, CYR]) {
        const i = alpha.indexOf(low);
        if (i >= 0 && low.length === 1) {
          const k = ks[alpha];
          if (!k.length) return ch;
          const sh = k[pos[alpha]++ % k.length];
          const o = alpha[(((i + sign * sh) % alpha.length) + alpha.length) % alpha.length];
          return ch === low ? o : o.toUpperCase();
        }
      }
      return ch;
    }).join("");
  }
  function cipherRows(text, key) {
    const rows = [];
    if (hasLetters(text)) {
      const best = bestCaesar(text);
      const cyr = [...text].some((c) => /[А-Яа-яЁё]/.test(c)) && ![...text].some((c) => /[A-Za-z]/.test(c));
      const max = cyr ? 33 : 26;
      for (let n = 1; n < max; n++) rows.push(R(`Цезарь, сдвиг ${n}${best.n === n && best.sc >= 0.5 ? "  ← вероятно" : ""}`, caesar(text, n)));
      rows.push(R("Атбаш", mapLetters(text, (i, L) => L - 1 - i)));
      if (key && /[A-Za-zА-Яа-яЁё]/.test(key)) rows.push(R(`Вижинер, расшифровать ключом «${key}»`, vigenere(text, key, -1)), R(`Вижинер, зашифровать ключом «${key}»`, vigenere(text, key, 1)));
      else rows.push(R("Вижинер", "Задай ключ командой key СЛОВО, и тут появятся шифрование и расшифровка."));
    }
    if (/[A-Za-z]/.test(text)) rows.push(R("ROT13", rot13(text)), R("ROT18", rot13(text).replace(/[0-9]/g, (d) => String((Number(d) + 5) % 10))));
    if (/[!-~]/.test(text)) rows.push(R("ROT47", text.replace(/[!-~]/g, (ch) => String.fromCharCode(33 + ((ch.charCodeAt(0) - 33 + 47) % 94)))));
    const s = text.replace(/\n/g, "");
    if (s.length >= 4) for (let n = 2; n <= 6 && n < s.length; n++) rows.push(R(`Rail Fence, ${n} рельса(ов), расшифровать`, railDecrypt(s, n)));
    return rows;
  }

  const HASH_LEN = { 8: "CRC32", 32: "MD5 (или NTLM, MD4)", 40: "SHA-1", 56: "SHA-224", 64: "SHA-256 (или SHA3-256)", 96: "SHA-384", 128: "SHA-512 (или SHA3-512)" };
  async function hashRows(text, ctx, key) {
    const rows = [];
    const t = text.trim();
    if (/^[0-9a-f]+$/i.test(t) && HASH_LEN[t.length]) rows.push(R("Введённое похоже на хеш", `${HASH_LEN[t.length]}, ${t.length} знаков. Хеш не расшифровывается, его можно только подобрать.`));
    const b = ctx.bytes(text);
    if (!b) return rows;
    rows.push(R("MD5", H.md5(b)), R("CRC32", H.crc32(b)));
    if (window.crypto && crypto.subtle) {
      for (const n of ["SHA-1", "SHA-256", "SHA-384", "SHA-512"]) rows.push(R(n, H.hex(new Uint8Array(await crypto.subtle.digest(n, b)))));
      if (key) {
        const kb = ctx.bytes(key) || U8.encode(key);
        for (const n of ["SHA-1", "SHA-256", "SHA-512"]) {
          const k = await crypto.subtle.importKey("raw", kb, { name: "HMAC", hash: n }, false, ["sign"]);
          rows.push(R(`HMAC-${n}`, H.hex(new Uint8Array(await crypto.subtle.sign("HMAC", k, b)))));
        }
      } else rows.push(R("HMAC", "Задай ключ командой key СЛОВО, и тут появятся HMAC-SHA-1, SHA-256 и SHA-512."));
    }
    return rows;
  }

  /* ---------- Пароль, фишинг, JWT (логика в analyze.js) ---------- */
  const A = window.CZAnalyze;
  const tr = (k, v) => window.CZ.t(k, v);
  function pwdRows(text) {
    const a = A.assess(text);
    return [R("Стойкость", tr("p.result", { level: tr("p.level" + a.level), bits: a.bits }).replace(/^[^:]+:\s*/, "")), ...a.tips.map((k) => R("Совет", tr("p.tip." + k)))];
  }
  function phishRows(text) {
    const r = A.analyzeUrl(text.split("\n")[0]);
    if (r.error) return [R("Ошибка", tr(r.error))];
    const level = r.score === 0 ? "ok" : r.score < 3 ? "warn" : "bad";
    return [R("Вердикт", tr("ph." + level)), ...r.reasons.map((x) => R("Признак", tr(x.key, x.vars)))];
  }
  function jwtRows(text) {
    try {
      const j = A.parseJwt(text);
      return [R("Заголовок", JSON.stringify(j.head, null, 2)), R("Данные", JSON.stringify(j.body, null, 2)),
        R("Подпись", j.sig ? `${j.sig.length} знаков. Подпись здесь не проверяется.` : "Подписи нет."), ...j.notes.map((n) => R("Заметка", n))];
    } catch (_) {
      return [R("Ошибка", "Это не похоже на JWT: нужны три части через точку, первые две в формате Base64 URL-safe с JSON внутри.")];
    }
  }

  /* ---------- Интерфейс: один ввод, инструменты по категориям ---------- */
  const ST = { cs: "utf-8", key: "", expect: "" };
  const copyBtn = (value) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "btn small"; b.textContent = "Копировать";
    b.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(value); b.textContent = "Скопировано"; } catch (_) { b.textContent = "Не вышло"; }
      setTimeout(() => { b.textContent = "Копировать"; }, 1300);
    });
    return b;
  };
  const wanted = {
    enc: (r) => r.label.startsWith("Закодировать") || r.label === "Результат",
    dec: (r) => r.label.startsWith("←") || r.label.startsWith("Это UTF-8"),
  };
  const inp = input;
  const HINTS = {
    enc: "Введи текст, и он сразу появится во всех форматах.",
    dec: "Вставь закодированную строку, и она сразу раскодируется.",
    auto: "Вставь непонятную строку. Сайт сам пробует цепочки: Base64, потом hex, потом ROT13 и так далее.",
    conv: "Введи число, дату, UNIX-время или цвет.",
    cipher: "Вставь шифртекст. Цезарь перебирается весь, Вижинеру нужен ключ.",
    hash: "Введи текст, чтобы получить хеши. Вставь хеш, чтобы узнать, на что он похож.",
    pwd: "Введи пароль, и сайт оценит его стойкость. Или набери gen 20. Всё считается у тебя в браузере.",
    phish: "Вставь ссылку, и сайт проверит её адрес на признаки фишинга. Саму страницу он не открывает.",
    jwt: "Вставь токен JWT (три части через точку), и сайт разберёт его на части.",
    diff: "Вставь старый и новый текст и нажми «Сравнить». Покажу, какие строки добавились и пропали.",
    json: "Вставь JSON, и сайт проверит его, разложит по отступам и сожмёт.",
    photo: "Выбери фото JPEG, PNG или WebP. Покажу камеру, дату и координаты и дам скачать копию без них. Файл никуда не отправляется.",
    filehash: "Выбери файл (до 200 МБ), и сайт посчитает SHA-256, SHA-1 и SHA-512. Файл никуда не отправляется.",
    filetype: "Выбери файл, и сайт посмотрит по первым байтам, что это на самом деле. Файл никуда не отправляется.",
    base64: "Введи текст, чтобы закодировать в Base64, или вставь Base64, чтобы раскодировать.",
    sha256: "Введи текст, и сайт посчитает SHA-256.",
    sha256file: "Выбери файл (до 200 МБ), и сайт посчитает SHA-256. Файл никуда не отправляется.",
    subnet: "Введи адрес IPv4 с маской, например 192.168.1.10/24.",
    ip: "Введи IPv4-адрес или домен и нажми Enter. Адрес уйдёт на сервер, чтобы найти настоящие данные о нём.",
    ports: "Введи номер порта или название службы.",
    mail: "Вставь заголовки письма. Gmail: открой письмо, ⋮, «Показать оригинал». Mail.ru: открой письмо, «Ещё», «Служебные заголовки».",
    headers: "Вставь HTTP-заголовки ответа сайта: из инструментов разработчика (F12, вкладка Network) или из curl -I. Сам сайт страница не запрашивает.",
  };
  let last = [], mode = "enc";

  const ctxFor = () => { const cs = ST.cs; return { cs, shift: 3, bytes: (x) => safe(() => toBytes(x, cs)) }; };
  function line(nameText, value) {
    const el = document.createElement("div"); el.className = "dc-line";
    const name = document.createElement("span"); name.className = "dc-name"; name.textContent = nameText;
    const val = document.createElement("pre"); val.className = "dc-val";
    val.textContent = value.length > 3000 ? value.slice(0, 3000) + "…" : value;
    el.append(name, val, copyBtn(value));
    return el;
  }
  const nameOf = (s, r) => (s.id === "mojibake" ? `Кракозябры: ${r.label.replace("Это UTF-8, прочитанный как ", "")}` : s.name);

  /* ---------- инструменты без кодировок: сравнение, JSON, подсети, порты ---------- */
  const T = window.CZText, N = window.CZNet, C = window.CZCheck;
  const MARK = { ok: "✓ ", warn: "! ", bad: "✗ ", info: "" };
  const checkLine = (r) => { const e = line(MARK[r.status] + r.name, r.text); e.dataset.status = r.status; return e; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
  const TOOLS = {
    diff(a) {
      const b = ST.text2 || "";
      if (!a && !b) return { note: HINTS.diff };
      const r = T.diffLines(a, b);
      if (r.error) return { note: r.error };
      if (!r.added && !r.removed) return { note: a === b ? "Тексты совпадают." : "Строки совпадают, отличаются только переводы строк." };
      const keep = new Uint8Array(r.rows.length); // изменения и по три строки вокруг них
      r.rows.forEach(([s], i) => { if (s !== " ") keep.fill(1, Math.max(0, i - 3), i + 4); });
      const view = el("div", "diff", "");
      let skipped = 0, shown = 0;
      const flush = () => { if (skipped) view.appendChild(el("div", "diff-skip", `… без изменений: ${skipped}`)); skipped = 0; };
      for (let i = 0; i < r.rows.length && shown < 2000; i++) {
        const [s, line] = r.rows[i];
        if (!keep[i]) { skipped++; continue; }
        flush();
        view.appendChild(el("div", s === "+" ? "diff-add" : s === "-" ? "diff-del" : "diff-same", `${s} ${line}`));
        shown++;
      }
      flush();
      if (shown === 2000) view.appendChild(el("div", "diff-skip", "… показаны первые 2000 строк"));
      return { nodes: [view], note: `Добавлено строк: ${r.added}, убрано: ${r.removed}.` };
    },
    json(a) {
      if (!a.trim()) return { note: HINTS.json };
      const r = T.formatJson(a);
      if (r.error) return { note: r.error, nodes: [line("Где ошибка", r.near)] };
      return { note: "JSON в порядке.", nodes: [line("С отступами", r.pretty), line("Сжато", r.compact)] };
    },
    mail(a) {
      if (!a.trim()) return { note: HINTS.mail };
      const r = C.analyzeMail(a);
      if (r.error) return { note: r.error };
      return { nodes: r.rows.map(checkLine), note: "Это записи из самого письма, их можно подделать. Верить стоит только тому, что добавил твой почтовый сервер." };
    },
    headers(a) {
      if (!a.trim()) return { note: HINTS.headers };
      const r = C.analyzeHttpHeaders(a);
      if (r.error) return { note: r.error };
      return { nodes: r.rows.map(checkLine), note: `Серьёзных проблем: ${r.bad}, замечаний: ${r.warn}. Это подсказка по заголовкам, а не проверка всего сайта.` };
    },
    subnet(a) {
      if (!a.trim()) return { note: HINTS.subnet };
      const r = N.subnet(a);
      if (r.error) return { note: r.error };
      const rows = [["Адрес", `${r.ip}/${r.bits}`], ["Тип адреса", r.kind], ["Маска", r.mask], ["Обратная маска (wildcard)", r.wildcard],
        ["Адрес сети", r.network], ["Широковещательный", r.broadcast || "нет (при /31 и /32)"], ["Первый узел", r.first], ["Последний узел", r.last],
        ["Узлов", String(r.hosts)], ["Всего адресов", String(r.total)]];
      return { note: "", nodes: rows.map(([n, v]) => line(n, v)) };
    },
    ports(a) {
      const r = N.findPorts(a);
      const nodes = r.list.map((p) => line(`${p.port} ${p.proto}`, `${p.name}: ${p.what}${p.risk ? `. ${p.risk[0].toUpperCase()}${p.risk.slice(1)}` : ""}`));
      return { nodes, note: r.note || `Портов в списке: ${r.list.length}` };
    },
  };

  /* ---------- инструменты для файлов ---------- */
  const F = window.CZFiles, fileIn = $("d-file");
  const MB = 1024 * 1024;
  const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());
  const hashes = new WeakMap(); // большой файл считаем один раз, пока вводят ожидаемый хеш
  function download(data, type, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([data], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  const FILE_TOOLS = {
    async photo(file) {
      if (file.size > 50 * MB) return { note: "Фото больше 50 МБ, такие здесь не разбираются." };
      const data = await bytesOf(file);
      const r = F.readPhoto(data);
      if (r.error) return { note: r.error };
      const nodes = r.rows.map(([n, v]) => line(n, v));
      if (!r.found.length) return { nodes, note: `${r.format}: метаданных не нашлось, чистить нечего.` };
      // если очистка ничего не меняет, в файле остался только поворот снимка
      const now = F.stripPhoto(data).bytes;
      if (now && now.length === data.length && now.every((x, i) => x === data[i])) return { nodes, note: `${r.format}: уже чисто, остался только поворот снимка.` };
      nodes.push(line("Что есть в файле кроме картинки", r.found.join(", ")));
      const save = el("button", "btn small", "Скачать без метаданных");
      save.type = "button";
      save.addEventListener("click", () => {
        const clean = F.stripPhoto(data);
        if (clean.error) { $("ap-status").textContent = clean.error; return; }
        download(clean.bytes, `image/${clean.ext === "jpg" ? "jpeg" : clean.ext}`, `${file.name.replace(/\.[^.]*$/, "")}-clean.${clean.ext}`);
      });
      nodes.push(save);
      return { nodes, note: `${r.format}. Копия без метаданных не пережимается. То, что видно на самом снимке (лица, адреса, номера), она не убирает.` };
    },
    async filehash(file) {
      if (file.size > 200 * MB) return { note: "Файл больше 200 МБ, браузер такой не потянет. Посчитай командой Get-FileHash или sha256sum." };
      if (!(window.crypto && crypto.subtle)) return { note: "Этот браузер не умеет считать хеши на этой странице." };
      if (!hashes.has(file)) hashes.set(file, bytesOf(file).then(F.hashAll));
      const list = await hashes.get(file);
      const m = F.matchHash(ST.expect, list);
      const note = !m ? "Чтобы сравнить, вставь ожидаемый хеш в поле выше." : m.error ? m.error
        : m.match ? `✓ Совпал (${m.algo}).` : "✗ Не совпал: это не тот файл или он изменён.";
      return { nodes: list.map(([n, v]) => line(n, v)), note };
    },
    async sha256file(file) {
      const out = await FILE_TOOLS.filehash(file);
      return { ...out, nodes: out.nodes && out.nodes.filter((n) => n.querySelector(".dc-name").textContent === "SHA-256") };
    },
    async filetype(file) {
      const r = F.detectType(await bytesOf(file.slice(0, 4096)), file.name);
      const nodes = [line("По содержимому", r.type), line("Расширение", r.ext ? `.${r.ext}` : "нет"),
        ...r.warnings.map(([level, text]) => line(`${MARK[level]}Внимание`, text))];
      return { nodes, note: r.known ? "Смотрю только начало файла. Вирусы здесь не проверяются." : "Не опознан не значит безопасен. Вирусы здесь не проверяются." };
    },
  };

  // Считает то, что набрано. Возвращает { nodes, note }: печатью занимается терминал.
  async function compute(raw, file) {
    if (FILE_TOOLS[mode]) {
      if (!file) return { note: HINTS[mode] };
      try { return await FILE_TOOLS[mode](file); } catch (_) { return { note: "Не получилось прочитать файл." }; }
    }
    if (mode === "ip") return ipLookup(raw);
    if (TOOLS[mode]) { last = []; return TOOLS[mode](raw); }
    const text = raw.slice(0, MAX);
    if (!text) return { note: HINTS[mode] };
    const ctx = ctxFor();
    const key = ST.key;
    let lines = [];
    if (mode === "enc" || mode === "dec") {
      const results = await Promise.all(SCHEMES.map(async (s) => {
        try { return { s, rows: (await s.run(text, ctx)) || [] }; } catch (_) { return { s, rows: [] }; }
      }));
      const pick = wanted[mode] === wanted.enc ? (r) => wanted.enc(r) : wanted.dec;
      last = [];
      for (const { s, rows } of results) for (const r of rows) if (pick(r)) { lines.push([nameOf(s, r), r.value]); if (mode === "enc") last.push({ s, r }); }
    } else if (mode === "base64") {
      last = [];
      const seen = new Set();
      for (const s of SCHEMES.filter((x) => x.id === "base64" || x.id === "base64url")) {
        for (const r of await s.run(text, ctx)) {
          if (seen.has(r.value)) continue;
          seen.add(r.value);
          lines.push([wanted.dec(r) ? r.label : s.name, r.value]);
        }
      }
      lines.sort((a, b) => b[0].startsWith("←") - a[0].startsWith("←")); // раскодированное — сверху
    } else if (mode === "sha256") {
      last = [];
      const keep = ["Введённое похоже на хеш", "SHA-256", "HMAC-SHA-256"];
      lines = (await hashRows(text, ctx, key)).filter((r) => keep.includes(r.label)).map((r) => [r.label, r.value]);
    } else {
      last = [];
      const rows = mode === "auto" ? await autoDecode(text, ctx) : mode === "conv" ? convRows(text) : mode === "cipher" ? cipherRows(text, key) : mode === "pwd" ? pwdRows(text) : mode === "phish" ? phishRows(text) : mode === "jwt" ? jwtRows(text) : await hashRows(text, ctx, key);
      lines = rows.map((r) => [r.label, r.value]);
    }
    const empty = {
      enc: "Для этого текста ничего не получилось.",
      dec: "Это не похоже ни на один формат. Попробуй другую кодировку символов.",
      auto: "Цепочки не нашлись. Попробуй режимы «Декодирование» и «Шифры».",
      conv: "Это не число, не дата и не цвет.",
      cipher: "В тексте нет букв для шифров.",
      hash: "Не получилось посчитать. Попробуй другую кодировку символов.",
      pwd: "", phish: "", jwt: "",
      base64: "Для этого текста ничего не получилось.",
      sha256: "Не получилось посчитать. Попробуй другую кодировку символов.",
    };
    const done = lines.length ? (mode === "auto" ? `Найдено цепочек: ${lines.length}` : `Строк: ${lines.length}`) : empty[mode];
    return { nodes: lines.map(([n, v]) => line(n, v)), note: done };
  }

  /* ---------- поиск по IP: настоящие данные с сервера ---------- */
  async function ipLookup(raw) {
    const q = raw.trim();
    if (!q) return { note: HINTS.ip };
    let d;
    try {
      const res = await fetch(`/api/public/ip?q=${encodeURIComponent(q)}`, { credentials: "same-origin" });
      d = await res.json();
    } catch (_) { return { note: "Сервер не ответил. Проверь интернет и попробуй ещё раз." }; }
    if (!d.ok) return { note: d.error };
    const rows = [];
    if (d.domain) rows.push(line("Домен", d.domain), line("IPv4-адреса домена", d.addresses.join(", ")));
    rows.push(line("IP-адрес", d.ip));
    if (d.special) {
      const k = N.subnet(`${d.ip}/32`);
      if (!k.error) rows.push(line("Тип адреса", k.kind));
      return { nodes: rows, note: "Это частный или служебный адрес: в открытых базах о нём ничего нет." };
    }
    const NO = "нет записи", FAIL = "источник не ответил";
    rows.push(line("Обратное имя (PTR)", d.ptr === null ? FAIL : d.ptr.join(", ") || NO));
    if (d.net === null) rows.push(line("Сеть", FAIL));
    else if (!d.net.asn) rows.push(line("Сеть", NO));
    else rows.push(line("Сеть (организация)", d.net.name || NO), line("Номер AS", `AS${d.net.asn}`), line("Блок адресов", d.net.prefix || NO),
      line("Страна регистрации", d.net.country || NO), line("Реестр", d.net.registry || NO), line("Выделен", d.net.allocated || NO));
    return { nodes: rows, note: "Это сведения о владельце блока адресов, а не о месте, где находится человек. Источники: Cloudflare DNS и Team Cymru." };
  }

  /* ---------- терминал: набрал, Enter — ответ печатается ниже ---------- */
  const modeBtns = [...document.querySelectorAll("[data-mode]")];
  const heads = [...document.querySelectorAll("[data-sec]")];
  const btnOf = (m) => modeBtns.find((b) => b.dataset.mode === m);
  const screen = $("cyt-screen"), form = $("cyt-form"), ps1 = $("cyt-ps1"), title = $("cyt-title");
  const groupOf = (m) => btnOf(m).dataset.group;
  const namesIn = (g) => modeBtns.filter((b) => b.dataset.group === g).map((b) => b.dataset.mode);
  let queue = Promise.resolve(), history_ = [], at = 0, lastFile = null;

  /* ---------- экраны с полями: файлы, письма, сравнение, JSON ---------- */
  const app = $("cy-app"), out = $("ap-out"), status = $("ap-status");
  const INPUT = { mail: "ap-mail", headers: "ap-headers", diff: "ap-old", json: "ap-json" };
  const GO = { mail: "Разобрать письмо", headers: "Проверить заголовки", diff: "Сравнить", json: "Проверить и форматировать" };
  const appModes = modeBtns.filter((b) => b.dataset.group !== "shell").map((b) => b.dataset.mode);
  const saved = {}; // результат каждого инструмента, чтобы не пропадал при переходах
  const paint = () => {
    out.replaceChildren(...(saved[mode]?.nodes || []));
    status.textContent = saved[mode]?.note || "";
  };
  async function runApp() {
    const m = mode, file = FILE_TOOLS[m] ? lastFile : undefined;
    if (FILE_TOOLS[m] && !file) return;
    if (m === "diff") ST.text2 = $("ap-new").value;
    status.textContent = "считаю…";
    let res;
    try { res = await compute(INPUT[m] ? $(INPUT[m]).value : "", file); } catch (_) { res = { note: "Не получилось выполнить команду." }; }
    if (file && file !== lastFile) return; // пока считали, выбрали другой файл
    saved[m] = res;
    if (mode === m) paint();
  }
  const dropFileResults = () => { for (const m of Object.keys(FILE_TOOLS)) delete saved[m]; };
  const takeFile = (file) => {
    if (!file) return;
    lastFile = file;
    dropFileResults();
    $("ap-name").textContent = file.name;
    paint();
    runApp();
  };

  const scroll = () => { screen.scrollTop = screen.scrollHeight; };
  // щелчок по любому месту окна ставит курсор в строку, выделение мышью не сбивается
  screen.addEventListener("click", (e) => { if (!e.target.closest("button, a") && !String(getSelection())) inp.focus({ preventScroll: true }); });
  const print = (text, cls, raw) => {
    const p = el("p", `cyt-ln ${cls || ""}`, text);
    if (raw) p.setAttribute("data-noi18n", "");
    box.appendChild(p); scroll();
    return p;
  };
  const note = (text) => print(text, "cyt-note");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // строки появляются по одной, как в настоящем терминале; длинный вывод не тормозим
  async function reveal(nodes) {
    for (let i = 0; i < nodes.length; i++) {
      box.appendChild(nodes[i]); scroll();
      if (i < 25) await sleep(35);
    }
  }
  async function exec(raw) {
    if (mode === "enc" && raw) lastText = raw.slice(0, MAX);
    const wait = mode === "ip" ? print("считаю…", "cyt-wait") : null;
    let out;
    try { out = await compute(raw); } catch (_) { out = { note: "Не получилось выполнить команду." }; }
    wait?.remove();
    await reveal(out.nodes || []);
    if (out.note) note(out.note);
  }

  // help по группам; названия инструментов берутся из кнопок, свои подписи только у служебных команд.
  // base64, sha256 и sha256file повторяют enc/dec, hash и filehash: в списке их нет, но команды работают.
  const HELP = [
    ["Сеть", ["ip", "ipconfig", "subnet", "ports"]],
    ["Кодирование", ["enc", "dec", "auto", "conv"]],
    ["Защита", ["url", "hash", "cipher", "jwt", "pwd", "gen 20"]],
    ["Экраны", ["photo", "filehash", "filetype", "mail", "headers", "diff", "json"]],
    ["Служебные", ["whoami", "man ip", "history", "date", "key СЛОВО", "charset windows-1251", "check", "help", "clear"]],
  ];
  const WHAT = {
    "gen 20": "сгенерировать пароль", "key СЛОВО": "ключ для cipher и hash", "charset windows-1251": "кодировка символов",
    check: "проверить, раскодируется ли обратно", help: "этот список", clear: "очистить экран",
    whoami: "что сайт видит о тебе", "man ip": "что делает команда", history: "введённые команды", date: "дата и время",
    ipconfig: "твой IP и провайдер",
  };
  // пример для man; нет в списке — пример это сама команда
  const EXAMPLE = {
    ip: "ip 8.8.8.8", subnet: "subnet 192.168.1.10/24", ports: "ports 22", enc: "enc Salom", dec: "dec U2Fsb20=", auto: "auto VTJGc2IyMD0=",
    conv: "conv #ff8800", url: "url http://paypa1.example.tk/login", hash: "hash Salom", cipher: "cipher Salom",
    jwt: "jwt eyJhbGciOiJub25lIn0.eyJzdWIiOiIxIn0.", pwd: "pwd qwerty123", gen: "gen 20", key: "key secret", charset: "charset koi8-r", man: "man ip",
  };
  function man(name) {
    const cmd = name.trim().toLowerCase();
    const own = Object.keys(WHAT).find((k) => k.split(" ")[0] === cmd);
    const what = own ? WHAT[own] : btnOf(ALIAS[cmd] || cmd)?.textContent;
    if (!what) return note(cmd ? "Такой команды нет. Набери help." : "Напиши, о какой команде рассказать: man ip");
    return reveal([line("Что делает", what), line("Пример", EXAMPLE[cmd] || cmd)]);
  }

  // whoami: только то, что браузер и так отдаёт любому сайту; IP и страну называет сам Cloudflare
  async function whoami() {
    const wait = print("считаю…", "cyt-wait");
    const trace = await fetch("/cdn-cgi/trace").then((r) => (r.ok ? r.text() : "")).catch(() => "");
    wait.remove();
    const get = (k) => new RegExp(`^${k}=(.*)$`, "m").exec(trace)?.[1];
    const ua = navigator.userAgent;
    const first = (list) => (list.find(([re]) => new RegExp(re).test(ua)) || [])[1] || "—";
    const loc = get("loc");
    const country = loc ? safe(() => new Intl.DisplayNames([window.CZLang || "ru"], { type: "region" }).of(loc)) || loc : null;
    await reveal([
      line("IP-адрес", get("ip") || "источник не ответил"),
      line("Страна", country || "источник не ответил"),
      line("Браузер", first([["Edg", "Edge"], ["OPR", "Opera"], ["YaBrowser", "Yandex"], ["SamsungBrowser", "Samsung Internet"], ["Firefox|FxiOS", "Firefox"], ["Chrome|CriOS", "Chrome"], ["Safari", "Safari"]])),
      line("Система", first([["Windows", "Windows"], ["Android", "Android"], ["iPhone|iPad|iPod", "iOS"], ["Mac OS X", "macOS"], ["Linux", "Linux"]])),
      line("Экран", `${window.screen.width}×${window.screen.height}`),
      line("Язык браузера", navigator.language),
      line("Часовой пояс", Intl.DateTimeFormat().resolvedOptions().timeZone || "—"),
    ]);
    note("Это видит любой сайт, который ты открываешь.");
  }

  // ip a / ipconfig: внешний адрес и чья это сеть. Локальный адрес и SIM-карту браузер сайту не отдаёт,
  // тип связи сообщают только некоторые браузеры (в основном Chrome на Android).
  const LINKS = { wifi: "Wi-Fi", ethernet: "Ethernet", cellular: "мобильная сеть (SIM)", bluetooth: "Bluetooth" };
  async function myNet() {
    const wait = print("считаю…", "cyt-wait");
    const d = await fetch("/api/public/ip?q=me", { credentials: "same-origin" }).then((r) => r.json()).catch(() => null);
    wait.remove();
    if (!d?.ok) return note(d?.error || "Сервер не ответил. Проверь интернет и попробуй ещё раз.");
    await reveal([
      line("IP-адрес", d.ip),
      line("Провайдер или оператор", d.org || "источник не ответил"),
      line("Номер AS", d.asn ? `AS${d.asn}` : "источник не ответил"),
      line("Тип связи", LINKS[navigator.connection?.type] || "браузер не сообщает"),
    ]);
    note("Это внешний адрес: его видят сайты. Локальный адрес (192.168…) браузер не отдаёт. С VPN здесь будет сеть VPN.");
  }

  function date() {
    const now = new Date();
    return reveal([line("Дата и время", now.toLocaleString(window.CZLang || "ru")), line("UTC", now.toISOString()), line("UNIX-время", String(Math.floor(now / 1000)))]);
  }
  const showHistory = () => history_.forEach((c, i) => print(`${i + 1}  ${c}`, "", true));
  const ALIAS = { url: "phish" }; // команда url, инструмент внутри называется phish
  const cmdOf = (m) => Object.keys(ALIAS).find((k) => ALIAS[k] === m) || m;
  function help() {
    for (const [group, cmds] of HELP) {
      print(group, "cyt-help-h");
      const grid = print("", "cyt-help");
      for (const cmd of cmds) {
        // команды не переводятся, но «СЛОВО» в key — это подсказка человеку, а не часть команды
        const c = el("b", "", window.CZtr ? window.CZtr(cmd) : cmd); c.setAttribute("data-noi18n", "");
        const item = el("span", "", "");
        item.append(c, el("small", "", WHAT[cmd] || btnOf(ALIAS[cmd] || cmd).textContent));
        grid.appendChild(item);
      }
    }
    scroll();
  }

  // что это, если команду не написали: узнаём только то, что нельзя перепутать
  const guess = (t) => {
    if (t.includes("\n")) return null;
    if (/^(\d{1,3}\.){3}\d{1,3}\s*(\/\s*\d{1,2}|\s255\.[\d.]+)$/.test(t)) return "subnet";
    if (/^eyJ[\w-]*\.[\w-]+\.[\w-]*$/.test(t)) return "jwt";
    if (/^https?:\/\/\S+$/i.test(t) || /^[\w-]+(\.[\w-]+)*\.[a-z][a-z0-9-]+\/\S*$/i.test(t)) return "phish";
    if (/^(\d{1,3}\.){3}\d{1,3}$|^[\w-]+(\.[\w-]+)*\.[a-z][a-z0-9-]+$/i.test(t)) return "ip";
    return null;
  };

  const CHARSETS = ["utf-8", "windows-1251", "koi8-r", "ibm866", "iso-8859-5", "windows-1252", "utf-16le"];
  async function run(value) {
    const text = value.replace(/\s+$/, "");
    const m = /^(\S+)(?:[ \t]+|\n|$)([\s\S]*)$/.exec(text);
    const word = m ? m[1].toLowerCase() : "", rest = m ? m[2] : "";
    const shown = word === "pwd" && rest ? "pwd ••••••••" : word === "key" && rest ? "key ••••" : text;
    print(`${ps1.textContent} ${shown.length > 400 ? shown.slice(0, 400) + "…" : shown}`, "cyt-cmd", true);
    if (word === "clear" && !rest) return box.replaceChildren();
    if ((word === "help" || word === "ls") && !rest) return help();
    if (word === "whoami" && !rest) return whoami();
    if (word === "history" && !rest) return showHistory();
    if (word === "date" && !rest) return date();
    if (word === "man") return man(rest);
    if (/^(ipconfig|ifconfig)$/.test(word) || (word === "ip" && /^(a|addr|address|config)$/i.test(rest))) return myNet();
    if (word === "check" && !rest) return checkBack();
    if (word === "key") { ST.key = rest; return note(rest ? "Ключ запомнен." : "Ключ убран."); }
    if (word === "charset") {
      if (!CHARSETS.includes(rest.toLowerCase())) return note(CHARSETS.join(", "));
      ST.cs = rest.toLowerCase(); return note(`charset: ${ST.cs}`);
    }
    if (word === "gen") {
      mode = "pwd";
      const len = Math.min(64, Math.max(8, Number.parseInt(rest, 10) || 16));
      const made = A.generate(len, ["lower", "upper", "digits", "symbols"]);
      await reveal([line("Пароль", made)]);
      return exec(made);
    }
    // команда открывает отдельный экран; текст после неё переносится в поле
    if (appModes.includes(word)) {
      open(word);
      if (rest && INPUT[word]) { $(INPUT[word]).value = rest; if (word !== "diff") await runApp(); }
      return;
    }
    // команда выбирает инструмент; всё после неё — данные
    const named = ALIAS[word] || word;
    let data = text;
    if (namesIn("shell").includes(named)) {
      mode = named;
      data = rest;
      if (!data) return note(HINTS[mode]);
    } else {
      if (!text) return;
      const found = guess(text.trim());
      if (!found) return note("Команда не найдена. Набери help.");
      mode = found; data = text.trim();
    }
    return exec(data);
  }

  // «Проверить обратно»: каждый результат кодирования раскодируем той же схемой и сравниваем с введённым текстом.
  let lastText = "";
  async function checkBack() {
    if (mode !== "enc") return note("Проверка работает в режиме «Кодирование».");
    if (!lastText || !last.length) return note("Сначала что-нибудь закодируй.");
    const ctx = ctxFor();
    let ok = 0, total = 0;
    const bad = [];
    for (const { s, r } of last) {
      if (s.sym) continue;
      total++;
      let good = r.value === lastText;
      if (!good) try { good = ((await s.run(r.value, ctx)) || []).some((x) => x.label.startsWith("←") && x.value === lastText); } catch (_) { good = false; }
      if (good) ok++; else bad.push(nameOf(s, r));
    }
    note(`Туда и обратно совпало: ${ok} из ${total}`);
    if (bad.length) print(`✗ ${bad.join(", ")}`, "cyt-note");
  }

  const submit = () => {
    const value = inp.value;
    inp.value = ""; inp.classList.remove("cyt-secret"); size();
    if (value && !/^\s*(pwd|key)\s/i.test(value)) { history_.push(value); at = history_.length; }
    queue = queue.then(() => run(value)).catch(() => note("Не получилось выполнить команду."));
  };
  const size = () => { inp.style.height = "auto"; inp.style.height = `${Math.min(inp.scrollHeight, 220)}px`; };
  // пароль и ключ в строке прячем точками
  inp.addEventListener("input", () => { inp.classList.toggle("cyt-secret", /^\s*(pwd|key)\s/i.test(inp.value)); size(); });
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
    else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !inp.value.includes("\n") && history_.length) {
      e.preventDefault();
      at = Math.max(0, Math.min(history_.length, at + (e.key === "ArrowUp" ? -1 : 1)));
      inp.value = history_[at] || ""; size();
    }
  });
  // пример: набирается в строку и выполняется по-настоящему, так видно, как писать самому
  document.querySelectorAll("[data-try]").forEach((b) => b.addEventListener("click", () => { mode = "enc"; inp.value = b.dataset.try; submit(); }));
  form.addEventListener("submit", (e) => { e.preventDefault(); submit(); });
  fileIn.addEventListener("change", () => { takeFile(fileIn.files[0]); fileIn.value = ""; });
  const drop = $("ap-drop");
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); takeFile(e.dataTransfer.files[0]); });
  $("ap-hash").addEventListener("input", (e) => { ST.expect = e.target.value.trim(); runApp(); });
  $("ap-go").addEventListener("click", runApp);
  app.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); runApp(); } });
  $("ap-clear").addEventListener("click", () => {
    app.querySelectorAll(`[data-pane="${groupOf(mode)}"] :is(textarea, input[type="text"])`).forEach((f) => { f.value = ""; });
    if (FILE_TOOLS[mode]) { lastFile = null; ST.expect = ""; $("ap-name").textContent = ""; dropFileResults(); }
    delete saved[mode];
    paint();
  });

  const setMode = (m) => {
    mode = m;
    const group = groupOf(m);
    if (group === "shell") return;
    heads.forEach((h) => { h.hidden = h.dataset.sec !== group; });
    modeBtns.filter((b) => b.dataset.group !== "shell").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.mode === m));
      b.hidden = b.dataset.group !== group;
    });
    $("ap-tabs").hidden = namesIn(group).length < 2;
    app.querySelectorAll("[data-pane]").forEach((p) => { p.hidden = p.dataset.pane !== group; });
    app.querySelectorAll("[data-for]").forEach((p) => { p.hidden = p.dataset.for !== m; });
    $("ap-expect").hidden = !["filehash", "sha256file"].includes(m);
    $("ap-hint").textContent = HINTS[m];
    $("ap-go").hidden = !GO[m];
    $("ap-go").textContent = GO[m] || "";
    paint();
    if (FILE_TOOLS[m] && lastFile) runApp();
  };
  // У карточки свой адрес (/cyphern#json): ссылкой можно поделиться, «Назад» работает.
  // В адрес попадает только название инструмента, введённый текст — никогда.
  const open = (m) => {
    if (m !== mode) history.pushState(null, "", "#" + m);
    view(groupOf(m) !== "shell"); setMode(m);
  };
  // Без якоря и с якорем команды (#ip) виден общий терминал с карточками, с якорем карточки — только её экран.
  const view = (card) => {
    $("cy-head").hidden = card; $("cy-cats").hidden = card; $("cy-tool").hidden = card; app.hidden = !card; };
  const fromHash = () => {
    const h = location.hash.slice(1);
    const m = ALIAS[h] || h;
    if (!h) { view(false); setMode("enc"); return; }
    if (!btnOf(m)) return; // чужие якоря (например, #main) ничего не меняют
    const card = groupOf(m) !== "shell";
    view(card); setMode(m);
    if (card) window.scrollTo(0, 0);
    else { $("cy-tool").scrollIntoView(); inp.focus({ preventScroll: true }); }
  };
  modeBtns.forEach((b) => b.addEventListener("click", () => open(b.dataset.mode)));
  // popstate приходит и при «Назад»/«Вперёд», и при ручной правке якоря в адресе
  window.addEventListener("popstate", fromHash);
  title.textContent = "cyberzen ~ shell";
  inp.maxLength = 100000;
  note("Набери help, чтобы увидеть команды. Enter — выполнить, Shift+Enter — новая строка.");
  note("IP, домен, ссылку и JWT можно вводить без команды.");
  // текст из строки «Запустить» на главной
  const handed = safe(() => sessionStorage.getItem("cz-text"));
  if (handed) safe(() => sessionStorage.removeItem("cz-text"));
  fromHash();
  if (handed) { inp.value = guess(handed.trim()) ? handed : `enc ${handed}`; submit(); }

  // Открыто для проверки схем из консоли браузера.
  window.CZDecode = { SCHEMES, toBytes, punyEncode, punyDecode, base32enc, base32dec, base45enc, base45dec, ascii85enc, ascii85dec, qpEnc, qpDec };
})();
