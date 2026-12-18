// Разбор заголовков письма и HTTP-заголовков сайта для CYPHERN. Только чистые функции, без DOM.
// Всё, что сюда вставляют, это чужие данные: длина каждого значения ограничена, чтобы разбор не вешал вкладку.
(function (root) {
  "use strict";

  const MAX_VALUE = 4000;
  const MAX_HOPS = 30;
  const row = (status, name, text) => ({ status, name, text }); // status: ok | warn | bad | info

  // «Имя: значение», строки с отступом продолжают предыдущий заголовок.
  function parseHeaders(lines) {
    const out = [];
    let cur = null;
    for (const raw of lines) {
      if (cur && (raw[0] === " " || raw[0] === "\t")) {
        if (cur.value.length < MAX_VALUE) cur.value = `${cur.value} ${raw.trim()}`.slice(0, MAX_VALUE);
        continue;
      }
      const m = /^([!-9;-~]{1,100}):(.*)$/.exec(raw);
      cur = m ? { name: m[1].toLowerCase(), value: m[2].trim().slice(0, MAX_VALUE) } : null;
      if (cur) out.push(cur);
    }
    return out;
  }
  const all = (hs, name) => hs.filter((h) => h.name === name).map((h) => h.value);

  /* ---------- письмо ---------- */
  // Темы и имена приходят в виде =?utf-8?B?…?= (RFC 2047).
  function decodeWords(s) {
    const word = /=\?([^?\s]+)\?([bBqQ])\?([^?\s]*)\?=/g;
    let out = "", last = 0, run = null, m;
    const flush = () => {
      if (!run) return;
      try { out += new TextDecoder(run.cs).decode(Uint8Array.from(run.bytes)); } catch (_) { out += run.raw; }
      run = null;
    };
    while ((m = word.exec(s))) {
      const between = s.slice(last, m.index);
      const cs = m[1].split("*")[0].toLowerCase();
      let bin = null;
      try {
        bin = m[2].toLowerCase() === "b" ? atob(m[3])
          : m[3].replace(/_/g, " ").replace(/=([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
      } catch (_) { /* испорченное слово показываем как есть */ }
      const joined = run && between.trim() === ""; // пробел между закодированными словами не значит ничего
      // одну букву могут разрезать между словами, поэтому байты складываем и только потом декодируем
      if (!joined || bin === null || run.cs !== cs) { flush(); if (!joined || bin === null) out += between; }
      if (bin === null) out += m[0];
      else {
        run = run || { cs, bytes: [], raw: "" };
        for (let i = 0; i < bin.length; i++) run.bytes.push(bin.charCodeAt(i) & 255);
        run.raw += m[0];
      }
      last = word.lastIndex;
    }
    flush();
    return out + s.slice(last);
  }

  // Из «Имя <user@host>» достаёт адрес, домен и отображаемое имя.
  function address(value) {
    const bare = value.replace(/"(?:[^"\\]|\\.)*"/g, " "); // угловые скобки внутри кавычек это часть имени
    const angle = [...bare.matchAll(/<([^<>]*)>/g)].pop();
    const email = (angle ? angle[1] : bare.split(/[\s<>(),;]+/).find((t) => t.includes("@")) || "").trim();
    const domain = email.includes("@") ? email.slice(email.lastIndexOf("@") + 1).toLowerCase().replace(/\.$/, "") : "";
    const cut = value.lastIndexOf("<");
    const name = cut > 0 ? decodeWords(value.slice(0, cut)).replace(/"/g, "").trim() : "";
    return { email, domain, name };
  }
  // Один домен или поддомен другого.
  const related = (a, b) => a === b || a.endsWith("." + b) || b.endsWith("." + a);

  const AUTH_STATUS = { pass: "ok", fail: "bad", softfail: "bad", permerror: "bad", policy: "warn", neutral: "warn", none: "warn", temperror: "warn" };

  function mailAuth(hs) {
    const results = all(hs, "authentication-results");
    const out = [];
    if (results.length) {
      // только самый верхний блок: его дописывает сервер получателя, нижние мог вложить отправитель
      const found = [...results[0].matchAll(/(?:^|[;\s])(spf|dkim|dmarc)\s*=\s*([a-z]+)/gi)].map((m) => [m[1].toLowerCase(), m[2].toLowerCase()]);
      for (const kind of ["spf", "dkim", "dmarc"]) {
        const values = found.filter(([k]) => k === kind).map(([, v]) => v);
        const name = kind.toUpperCase();
        if (!values.length) out.push(row("warn", name, "нет результата"));
        // подписей DKIM бывает несколько, достаточно одной прошедшей
        else { const v = values.includes("pass") ? "pass" : values[0]; out.push(row(AUTH_STATUS[v] || "warn", name, v)); }
      }
      out.push(row("info", "Кто проверял", results[0].split(";")[0].trim() || "не указано"));
      if (results.length > 1) out.push(row("info", "Другие блоки проверки", `${results.length - 1}, не учитываются: их мог вложить отправитель`));
    } else {
      const spf = all(hs, "received-spf")[0];
      const v = spf ? (/^[a-z]+/i.exec(spf) || [""])[0].toLowerCase() : "";
      if (v) out.push(row(AUTH_STATUS[v] || "warn", "SPF", v));
      out.push(row("warn", "Проверки отправителя", "нет заголовка Authentication-Results, поэтому DKIM и DMARC неизвестны"));
    }
    return out;
  }

  function analyzeMail(src) {
    const lines = src.split(/\r?\n/);
    let start = 0;
    while (start < lines.length && !lines[start].trim()) start++;
    const end = lines.findIndex((l, i) => i >= start && !l.trim()); // после пустой строки начинается тело письма
    const hs = parseHeaders(lines.slice(start, end < 0 ? lines.length : end));
    if (!hs.some((h) => ["from", "received", "return-path", "authentication-results", "subject"].includes(h.name)))
      return { error: "Это не похоже на заголовки письма: нет строк From, Received, Subject и других." };

    const out = [];
    const froms = all(hs, "from");
    const from = froms.length ? address(froms[0]) : null;
    if (from) out.push(row("info", "От кого", decodeWords(froms[0])));
    else out.push(row("warn", "От кого", "заголовка From нет"));
    if (froms.length > 1) out.push(row("bad", "Несколько From", `их ${froms.length}: у настоящего письма отправитель один`));
    for (const [name, label] of [["to", "Кому"], ["subject", "Тема"], ["date", "Дата"]]) {
      const v = all(hs, name)[0];
      if (v) out.push(row("info", label, decodeWords(v)));
    }

    if (from && from.domain) {
      const shown = from.name.split(/[\s<>(),;]+/).find((t) => t.includes("@"));
      const fake = shown ? address(shown).domain : "";
      if (fake && !related(fake, from.domain)) out.push(row("bad", "Имя отправителя", `в имени написан адрес на ${fake}, а письмо с ${from.domain}`));
      if (/[^\x00-\x7f]/.test(from.domain) || /(^|\.)xn--/.test(from.domain))
        out.push(row("warn", "Домен отправителя", `${from.domain}: не латиницей, так подделывают известные адреса`));
    }
    for (const [name, label, why] of [
      ["reply-to", "Reply-To", "ответ уйдёт не отправителю"],
      ["return-path", "Return-Path", "у рассылок так бывает, у личного или банковского письма это повод проверить"],
    ]) {
      const v = all(hs, name)[0];
      if (!v) continue;
      const a = address(v);
      if (!a.domain) out.push(row("info", label, v));
      else if (!from || !from.domain) out.push(row("info", label, a.email));
      else if (related(a.domain, from.domain)) out.push(row("ok", label, `${a.email}, домен совпадает с From`));
      else out.push(row("warn", label, `${a.email}: домен не совпадает с From (${from.domain}); ${why}`));
    }

    out.push(...mailAuth(hs));

    const hops = all(hs, "received").reverse(); // каждый сервер дописывает свою строку сверху
    hops.slice(0, MAX_HOPS).forEach((v, i) => {
      const semi = v.lastIndexOf(";");
      const head = semi < 0 ? v : v.slice(0, semi);
      const src0 = /(?:^|\s)from\s+(\S+(?:\s+\([^)]*\))?)/i.exec(head);
      const dst = /(?:^|\s)by\s+(\S+)/i.exec(head);
      const parts = [src0 && `от ${src0[1]}`, dst && `принял ${dst[1]}`].filter(Boolean);
      const when = semi < 0 ? "" : v.slice(semi + 1).trim();
      out.push(row("info", `Путь, шаг ${i + 1}`, `${parts.join(", ") || head}${when ? `; ${when}` : ""}`));
    });
    if (hops.length > MAX_HOPS) out.push(row("info", "Путь", `показаны первые ${MAX_HOPS} шагов из ${hops.length}`));
    return { rows: out };
  }

  /* ---------- HTTP-заголовки сайта ---------- */
  function directives(policy) {
    const map = new Map();
    for (const part of policy.split(";")) {
      const [name, ...values] = part.trim().split(/\s+/);
      const key = name.toLowerCase();
      if (key && !map.has(key)) map.set(key, values.map((v) => v.toLowerCase())); // повтор директивы браузер не читает
    }
    return map;
  }

  function scriptWeakness(sources) {
    const strict = sources.includes("'strict-dynamic'");
    const keyed = sources.some((s) => /^'(nonce-|sha256-|sha384-|sha512-)/.test(s));
    const weak = [];
    if (sources.includes("'unsafe-inline'") && !keyed && !strict) weak.push("'unsafe-inline' разрешает вставленный в страницу код");
    if (sources.includes("'unsafe-eval'")) weak.push("'unsafe-eval' разрешает выполнять строки как код");
    const wide = strict ? [] : sources.filter((s) => s === "*" || s === "http:" || s === "https:" || s === "data:");
    if (wide.length) weak.push(`${wide.join(" ")} пускает скрипты откуда угодно`);
    return weak;
  }

  // Несколько политик действуют вместе, поэтому слабость остаётся, только если она есть в каждой.
  function checkCsp(policies) {
    const lists = policies.map((p) => p.get("script-src") || p.get("default-src")).filter(Boolean);
    if (!lists.length) return row("warn", "Content-Security-Policy", "есть, но скрипты не ограничены: нет ни script-src, ни default-src");
    const weak = lists.map(scriptWeakness);
    if (weak.every((w) => w.length)) return row("warn", "Content-Security-Policy", weak[0].join("; "));
    return row("ok", "Content-Security-Policy", "есть, явных дыр для скриптов не видно");
  }

  function checkCookie(value) {
    const [pair, ...attrs] = value.split(";").map((s) => s.trim());
    const name = pair.split("=")[0] || "без имени";
    const flags = new Map(attrs.map((a) => { const [k, v = ""] = a.split("="); return [k.trim().toLowerCase(), v.trim().toLowerCase()]; }));
    const bad = [];
    if (!flags.has("secure")) bad.push("нет Secure: уйдёт и по незащищённому HTTP");
    if (!flags.has("httponly")) bad.push("нет HttpOnly: скрипт на странице сможет её прочитать");
    if (!flags.has("samesite")) bad.push("нет SameSite");
    else if (flags.get("samesite") === "none") bad.push("SameSite=None: отправляется и с чужих сайтов");
    return row(bad.length ? "warn" : "ok", `Cookie ${name}`, bad.length ? bad.join("; ") : "Secure, HttpOnly и SameSite на месте");
  }

  function analyzeHttpHeaders(src) {
    let lines = src.split(/\r?\n/).map((l) => (l.startsWith("<") ? l.replace(/^< ?/, "") : l)); // вывод curl -v
    // после переадресаций в выводе несколько ответов, проверяем последний
    let start = 0;
    for (let i = lines.length - 1; i >= 0; i--) if (/^HTTP\/\d/i.test(lines[i])) { start = i + 1; break; }
    while (start < lines.length && !lines[start].trim()) start++;
    const end = lines.findIndex((l, i) => i >= start && !l.trim());
    const hs = parseHeaders(lines.slice(start, end < 0 ? lines.length : end));
    if (!hs.length) return { error: "Не вижу заголовков. Нужны строки вида «content-type: text/html»." };

    const out = [];
    const hsts = all(hs, "strict-transport-security")[0];
    const age = hsts === undefined ? null : /(?:^|;)\s*max-age\s*=\s*"?(\d+)/i.exec(hsts);
    if (hsts === undefined) out.push(row("bad", "Strict-Transport-Security", "нет: браузер может пойти на сайт по незащищённому HTTP"));
    else if (!age || Number(age[1]) === 0) out.push(row("bad", "Strict-Transport-Security", "не работает: max-age отсутствует или равен 0"));
    else if (Number(age[1]) < 15552000) out.push(row("warn", "Strict-Transport-Security", `слишком короткий срок (${age[1]} с), нужно от 15552000 (полгода)`));
    else out.push(row("ok", "Strict-Transport-Security", /includesubdomains/i.test(hsts) ? "есть, вместе с поддоменами" : "есть, но без includeSubDomains"));

    // через запятую в одном заголовке могут прийти несколько политик
    const policies = all(hs, "content-security-policy").flatMap((v) => v.split(",")).filter((v) => v.trim()).map(directives);
    if (policies.length) out.push(checkCsp(policies));
    else if (all(hs, "content-security-policy-report-only").length)
      out.push(row("warn", "Content-Security-Policy", "только Report-Only: нарушения записываются, но не блокируются"));
    else out.push(row("bad", "Content-Security-Policy", "нет: внедрённый на страницу скрипт ничто не остановит"));

    const ancestors = policies.map((p) => p.get("frame-ancestors")).filter(Boolean);
    const xfo = (all(hs, "x-frame-options")[0] || "").toLowerCase();
    const open = (list) => list.some((s) => s === "*" || s === "http:" || s === "https:");
    if (ancestors.length) out.push(ancestors.every(open)
      ? row("warn", "Защита от фреймов", "frame-ancestors разрешает встраивать страницу кому угодно")
      : row("ok", "Защита от фреймов", "задана через frame-ancestors"));
    else if (xfo === "deny" || xfo === "sameorigin") out.push(row("ok", "Защита от фреймов", `X-Frame-Options: ${xfo.toUpperCase()}`));
    else out.push(row("bad", "Защита от фреймов", xfo ? `X-Frame-Options со значением «${xfo}» браузеры не понимают` : "нет: страницу можно спрятать во фрейме и подсунуть клики"));

    const nosniff = (all(hs, "x-content-type-options")[0] || "").split(",")[0].trim().toLowerCase() === "nosniff";
    out.push(nosniff ? row("ok", "X-Content-Type-Options", "nosniff") : row("warn", "X-Content-Type-Options", "нужно значение nosniff"));

    const KNOWN = ["no-referrer", "no-referrer-when-downgrade", "origin", "origin-when-cross-origin", "same-origin", "strict-origin", "strict-origin-when-cross-origin", "unsafe-url"];
    const ref = all(hs, "referrer-policy").join(",").toLowerCase().split(",").map((s) => s.trim()).filter((s) => KNOWN.includes(s)).pop();
    if (!ref) out.push(row("warn", "Referrer-Policy", "не задана"));
    else if (ref === "unsafe-url" || ref === "no-referrer-when-downgrade") out.push(row("warn", "Referrer-Policy", `${ref}: полный адрес страницы уходит на чужие сайты`));
    else out.push(row("ok", "Referrer-Policy", ref));

    out.push(all(hs, "permissions-policy").length ? row("ok", "Permissions-Policy", "есть")
      : row("warn", "Permissions-Policy", "нет: камера, микрофон и геолокация не ограничены заголовком"));

    out.push(...all(hs, "set-cookie").map(checkCookie));

    if (all(hs, "access-control-allow-origin")[0] === "*") out.push(row("warn", "Access-Control-Allow-Origin", "*: ответ может читать любой сайт; нормально только для открытых данных"));
    for (const name of ["server", "x-powered-by", "x-aspnet-version"]) {
      const v = all(hs, name)[0];
      if (v && /\d/.test(v)) out.push(row("warn", name, `«${v}» выдаёт версию, по ней ищут известные уязвимости`));
    }
    return { rows: out, bad: out.filter((r) => r.status === "bad").length, warn: out.filter((r) => r.status === "warn").length };
  }

  root.CZCheck = { analyzeMail, analyzeHttpHeaders, decodeWords };
})(globalThis);
