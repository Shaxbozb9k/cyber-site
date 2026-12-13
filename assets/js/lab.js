// Лаборатория: фильтр категорий и три инструмента (кодировщик, шифр Цезаря, декодер JWT).
// Всё считается в браузере. Тексты результатов выводятся через textContent.
(() => {
  const $ = (id) => document.getElementById(id);
  const utf8 = new TextEncoder();
  const utf8Strict = new TextDecoder("utf-8", { fatal: true });

  function setStatus(el, text, level) {
    el.textContent = text;
    el.dataset.level = level || "";
  }

  /* ---------- Фильтр категорий ---------- */
  const chips = document.querySelectorAll("[data-cat-filter]");
  const cats = document.querySelectorAll(".lab-cat");
  function showCat(f) {
    chips.forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.catFilter === f)));
    cats.forEach((s) => { s.hidden = f !== "all" && s.dataset.cat !== f; });
  }
  chips.forEach((c) => c.addEventListener("click", () => showCat(c.dataset.catFilter)));
  // Ссылка вида /lab#cat-enc или /lab#jwt: прокручиваем к нужному месту после отрисовки.
  if (location.hash) {
    const target = document.getElementById(location.hash.slice(1));
    if (target) requestAnimationFrame(() => target.scrollIntoView());
  }

  /* ---------- Кодировщик ---------- */
  const bytesToBinaryString = (bytes) => { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return s; };
  const toB64 = (bytes) => btoa(bytesToBinaryString(bytes));
  const fromB64 = (str) => {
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
  const hexByte = (b) => b.toString(16).padStart(2, "0");

  const FORMATS = {
    base64: {
      enc: (s) => toB64(utf8.encode(s)),
      dec: (s) => utf8Strict.decode(fromB64(s.replace(/\s+/g, ""))),
    },
    base64url: {
      enc: (s) => toB64(utf8.encode(s)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
      dec: (s) => utf8Strict.decode(fromB64(b64urlFix(s))),
    },
    url: {
      enc: (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase()),
      dec: (s) => decodeURIComponent(s),
    },
    hex: {
      enc: (s) => [...utf8.encode(s)].map(hexByte).join(" "),
      dec: (s) => {
        const h = s.replace(/0x/gi, "").replace(/[\s,:;-]+/g, "");
        if (h.length % 2 || /[^0-9a-f]/i.test(h)) throw new Error("hex");
        const out = new Uint8Array(h.length / 2);
        for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
        return utf8Strict.decode(out);
      },
    },
    binary: {
      enc: (s) => [...utf8.encode(s)].map((b) => b.toString(2).padStart(8, "0")).join(" "),
      dec: (s) => {
        const b = s.replace(/\s+/g, "");
        if (b.length % 8 || /[^01]/.test(b)) throw new Error("bin");
        const out = new Uint8Array(b.length / 8);
        for (let i = 0; i < out.length; i++) out[i] = parseInt(b.slice(i * 8, i * 8 + 8), 2);
        return utf8Strict.decode(out);
      },
    },
    html: {
      enc: (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
      dec: (s) => {
        // textarea разбирает только сущности и не выполняет разметку
        const ta = document.createElement("textarea");
        ta.innerHTML = s;
        return ta.value;
      },
    },
    unicode: {
      enc: (s) => [...s].map((ch) => {
        const cp = ch.codePointAt(0);
        if (cp < 128) return ch;
        const units = ch.length === 2 ? [ch.charCodeAt(0), ch.charCodeAt(1)] : [cp];
        return units.map((u) => "\\u" + u.toString(16).toUpperCase().padStart(4, "0")).join("");
      }).join(""),
      dec: (s) => s.replace(/\\u\{([0-9a-f]{1,6})\}|\\u([0-9a-f]{4})/gi, (m, a, b) => {
        const cp = parseInt(a || b, 16);
        if (cp > 0x10FFFF) throw new Error("uni");
        return String.fromCodePoint(cp);
      }),
    },
  };

  const eIn = $("e-in"), eOut = $("e-out"), eFmt = $("e-fmt"), eStatus = $("e-status");
  const eDir = () => document.querySelector('input[name="e-dir"]:checked').value;
  function runEncode() {
    if (!eIn.value) { eOut.value = ""; setStatus(eStatus, "", ""); return; }
    try {
      eOut.value = FORMATS[eFmt.value][eDir()](eIn.value);
      setStatus(eStatus, "", "");
    } catch (_) {
      eOut.value = "";
      setStatus(eStatus, "Не получилось декодировать: текст не похож на выбранный формат.", "bad");
    }
  }
  eIn.addEventListener("input", runEncode);
  eFmt.addEventListener("change", runEncode);
  document.querySelectorAll('input[name="e-dir"]').forEach((r) => r.addEventListener("change", runEncode));
  $("e-swap").addEventListener("click", () => {
    eIn.value = eOut.value;
    const next = eDir() === "enc" ? "dec" : "enc";
    document.querySelector(`input[name="e-dir"][value="${next}"]`).checked = true;
    runEncode();
  });
  $("e-copy").addEventListener("click", async () => {
    if (!eOut.value) return;
    try {
      await navigator.clipboard.writeText(eOut.value);
      setStatus(eStatus, "Скопировано.", "ok");
    } catch (_) {
      eOut.select();
      setStatus(eStatus, "Не удалось скопировать автоматически: выдели текст и нажми Ctrl+C.", "warn");
    }
  });

  /* ---------- Шифр Цезаря ---------- */
  const ALPHABETS = {
    lat: "abcdefghijklmnopqrstuvwxyz",
    cyr: "абвгдеёжзийклмнопрстуфхцчшщъыьэюя",
  };
  function caesar(text, alpha, shift) {
    const L = alpha.length;
    const n = ((shift % L) + L) % L;
    return [...text].map((ch) => {
      const low = ch.toLowerCase();
      const i = low.length === 1 ? alpha.indexOf(low) : -1;
      if (i < 0) return ch;
      const out = alpha[(i + n) % L];
      return ch === low ? out : out.toUpperCase();
    }).join("");
  }
  const cIn = $("c-in"), cOut = $("c-out"), cAlpha = $("c-alpha"), cShift = $("c-shift"), cBrute = $("c-brute");
  const cDir = () => document.querySelector('input[name="c-dir"]:checked').value;
  function runCaesar() {
    const alpha = ALPHABETS[cAlpha.value];
    cShift.max = String(alpha.length - 1);
    const raw = Number.parseInt(cShift.value, 10);
    const shift = Number.isFinite(raw) ? raw : 0;
    cOut.value = caesar(cIn.value, alpha, cDir() === "enc" ? shift : -shift);
    // Все сдвиги: только для первых 120 знаков, чтобы список оставался читаемым.
    const sample = cIn.value.slice(0, 120);
    const lines = [];
    if (sample) for (let n = 1; n < alpha.length; n++) lines.push(`${String(n).padStart(2, " ")}: ${caesar(sample, alpha, -n)}`);
    cBrute.textContent = lines.join("\n");
  }
  [cIn, cAlpha, cShift].forEach((el) => el.addEventListener("input", runCaesar));
  document.querySelectorAll('input[name="c-dir"]').forEach((r) => r.addEventListener("change", runCaesar));
  $("c-rot13").addEventListener("click", () => { cAlpha.value = "lat"; cShift.value = "13"; runCaesar(); });

  /* ---------- Декодер JWT ---------- */
  const SAMPLE_JWT = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";
  const jIn = $("j-in"), jStatus = $("j-status"), jChecks = $("j-checks"), jParts = $("j-parts");

  function parseJwtPart(part) {
    const obj = JSON.parse(utf8Strict.decode(fromB64(b64urlFix(part))));
    if (obj === null || typeof obj !== "object" || Array.isArray(obj)) throw new Error("jwt");
    return obj;
  }
  const fmtTs = (sec) => new Date(sec * 1000).toLocaleString("ru-RU");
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
  function runJwt() {
    jChecks.replaceChildren();
    const raw = jIn.value.trim();
    if (!raw) { jParts.hidden = true; setStatus(jStatus, "", ""); return; }
    const parts = raw.split(".");
    try {
      if (parts.length !== 3) throw new Error("jwt");
      const head = parseJwtPart(parts[0]);
      const body = parseJwtPart(parts[1]);
      $("j-head").textContent = JSON.stringify(head, null, 2);
      $("j-body").textContent = JSON.stringify(body, null, 2);
      jParts.hidden = false;
      setStatus(jStatus, parts[2] ? `Токен разобран. Подпись (${parts[2].length} знаков) не проверяется.` : "Токен разобран. Подписи в нём нет.", "ok");
      for (const text of jwtNotes(head, body)) {
        const li = document.createElement("li");
        li.textContent = text;
        jChecks.appendChild(li);
      }
    } catch (_) {
      jParts.hidden = true;
      setStatus(jStatus, "Это не похоже на JWT: нужны три части через точку, первые две в формате Base64 URL-safe с JSON внутри.", "bad");
    }
  }
  jIn.addEventListener("input", runJwt);
  $("j-sample").addEventListener("click", () => { jIn.value = SAMPLE_JWT; runJwt(); });

  // Открыто для проверки алгоритмов из консоли браузера.
  window.CZLab = { FORMATS, caesar, ALPHABETS, parseJwtPart };
})();
