// Инструменты страницы tools.html. Всё считается локально в браузере, ничего не отправляется.
// Тексты берутся из словаря в main.js через window.CZ.t().
(() => {
  const t = (k, v) => window.CZ.t(k, v);
  const $ = (id) => document.getElementById(id);

  /* ---------- 1. Проверка пароля ---------- */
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

  let pwState = null;
  function renderPassword() {
    const out = $("pw-out"), list = $("pw-tips"), bar = $("pw-bar");
    list.replaceChildren();
    if (!pwState) { out.textContent = ""; bar.dataset.level = "0"; return; }
    bar.dataset.level = String(pwState.level + 1);
    out.textContent = t("p.result", { level: t("p.level" + pwState.level), bits: pwState.bits });
    for (const k of pwState.tips) {
      const li = document.createElement("li");
      li.textContent = t("p.tip." + k);
      list.appendChild(li);
    }
  }
  const pwIn = $("pw-in");
  pwIn.addEventListener("input", () => { pwState = pwIn.value ? assess(pwIn.value) : null; renderPassword(); });
  $("pw-show").addEventListener("change", (e) => { pwIn.type = e.target.checked ? "text" : "password"; });

  /* ---------- 2. Генератор паролей ---------- */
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

  const genLen = $("gen-len"), genOut = $("gen-out"), genStatus = $("gen-status");
  function runGenerate() {
    const kinds = ["lower", "upper", "digits", "symbols"].filter((k) => $("gen-" + k).checked);
    genStatus.dataset.level = "";
    if (!kinds.length) {
      genOut.value = "";
      genStatus.textContent = t("g.nochar");
      genStatus.dataset.level = "bad";
      return;
    }
    genStatus.textContent = "";
    genOut.value = generate(Number(genLen.value), kinds);
  }
  genLen.addEventListener("input", () => { $("gen-len-out").textContent = genLen.value; runGenerate(); });
  $("gen-btn").addEventListener("click", runGenerate);
  ["lower", "upper", "digits", "symbols"].forEach((k) => $("gen-" + k).addEventListener("change", runGenerate));
  $("gen-copy").addEventListener("click", async () => {
    if (!genOut.value) return;
    try {
      await navigator.clipboard.writeText(genOut.value);
      genStatus.textContent = t("g.copied");
      genStatus.dataset.level = "ok";
    } catch (_) {
      genOut.select();
      genStatus.textContent = t("g.copyfail");
      genStatus.dataset.level = "warn";
    }
  });
  runGenerate();

  /* ---------- 3. Хеши ---------- */
  const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

  function md5(bytes) {
    const K = new Uint32Array(64);
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
    const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    const len = bytes.length;
    const blocks = ((len + 8) >> 6) + 1;
    const buf = new Uint8Array(blocks * 64);
    buf.set(bytes);
    buf[len] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(blocks * 64 - 8, (len * 8) >>> 0, true);
    dv.setUint32(blocks * 64 - 4, Math.floor((len * 8) / 4294967296), true);
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    const rotl = (x, c) => ((x << c) | (x >>> (32 - c))) >>> 0;
    for (let blk = 0; blk < blocks; blk++) {
      const M = new Uint32Array(16);
      for (let j = 0; j < 16; j++) M[j] = dv.getUint32(blk * 64 + j * 4, true);
      let A = a0, B = b0, C = c0, D = d0;
      for (let i = 0; i < 64; i++) {
        let F, g;
        if (i < 16) { F = (B & C) | (~B & D); g = i; }
        else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
        else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
        else { F = C ^ (B | ~D); g = (7 * i) % 16; }
        F = (F + A + K[i] + M[g]) >>> 0;
        A = D; D = C; C = B;
        B = (B + rotl(F, S[(i >> 4) * 4 + (i % 4)])) >>> 0;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    const out = new Uint8Array(16), odv = new DataView(out.buffer);
    [a0, b0, c0, d0].forEach((v, i) => odv.setUint32(i * 4, v, true));
    return hex(out);
  }

  const hIn = $("h-in"), hSha = $("h-sha"), hMd5 = $("h-md5");
  let hashSeq = 0;
  async function renderHash() {
    const my = ++hashSeq;
    if (!hIn.value) { hSha.textContent = ""; hMd5.textContent = ""; return; }
    const bytes = new TextEncoder().encode(hIn.value);
    hMd5.textContent = md5(bytes);
    if (window.crypto && crypto.subtle) {
      const d = await crypto.subtle.digest("SHA-256", bytes);
      if (my === hashSeq) hSha.textContent = hex(new Uint8Array(d));
    } else {
      hSha.textContent = t("h.nosub");
    }
  }
  hIn.addEventListener("input", renderHash);

  /* ---------- 4. Проверка ссылки ---------- */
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

  let phState = null;
  function renderPhishing() {
    const out = $("ph-out"), list = $("ph-why");
    list.replaceChildren();
    if (!phState) { out.textContent = ""; out.dataset.level = ""; return; }
    if (phState.error) { out.textContent = t(phState.error); out.dataset.level = "warn"; return; }
    const level = phState.score === 0 ? "ok" : phState.score < 3 ? "warn" : "bad";
    out.textContent = t("ph." + level);
    out.dataset.level = level;
    for (const r of phState.reasons) {
      const li = document.createElement("li");
      li.textContent = t(r.key, r.vars);
      list.appendChild(li);
    }
  }
  const runPhishing = () => { phState = analyzeUrl($("ph-in").value); renderPhishing(); };
  $("ph-btn").addEventListener("click", runPhishing);
  $("ph-in").addEventListener("keydown", (e) => { if (e.key === "Enter") runPhishing(); });

  // При смене языка перерисовываем динамические тексты.
  document.addEventListener("langchange", () => {
    renderPassword();
    renderPhishing();
    if (genStatus.dataset.level === "bad") runGenerate(); else genStatus.textContent = "";
  });

  // Открыто для автоматической проверки алгоритмов (консоль браузера, тесты).
  window.CZTools = { assess, analyzeUrl, md5, generate };
})();
