// Сравнение текстов по строкам и разбор JSON для CYPHERN. Только чистые функции, без DOM.
(function (root) {
  "use strict";

  const MAX_LINES = 3000; // таблица сравнения растёт как строки × строки

  /* ---------- сравнение: наибольшая общая подпоследовательность строк ---------- */
  function diffLines(a, b) {
    const x = a === "" ? [] : a.split(/\r?\n/);
    const y = b === "" ? [] : b.split(/\r?\n/);
    if (x.length > MAX_LINES || y.length > MAX_LINES) return { error: `Слишком длинно: не больше ${MAX_LINES} строк в каждом тексте.` };
    let head = 0;
    while (head < x.length && head < y.length && x[head] === y[head]) head++;
    let tail = 0;
    while (tail < x.length - head && tail < y.length - head && x[x.length - 1 - tail] === y[y.length - 1 - tail]) tail++;
    const p = x.slice(head, x.length - tail), q = y.slice(head, y.length - tail);
    const w = q.length + 1;
    const len = new Uint16Array((p.length + 1) * w); // len[i][j] — длина общей части хвостов p[i…] и q[j…]
    for (let i = p.length - 1; i >= 0; i--) {
      for (let j = q.length - 1; j >= 0; j--) {
        len[i * w + j] = p[i] === q[j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
      }
    }
    const rows = x.slice(0, head).map((s) => [" ", s]);
    let i = 0, j = 0;
    while (i < p.length || j < q.length) {
      if (i < p.length && j < q.length && p[i] === q[j]) { rows.push([" ", p[i]]); i++; j++; }
      else if (i < p.length && (j === q.length || len[(i + 1) * w + j] >= len[i * w + j + 1])) rows.push(["-", p[i++]]);
      else rows.push(["+", q[j++]]);
    }
    for (const s of x.slice(x.length - tail)) rows.push([" ", s]);
    return { rows, added: rows.filter((r) => r[0] === "+").length, removed: rows.filter((r) => r[0] === "-").length };
  }

  /* ---------- JSON ---------- */
  // Значения не пересобираются через JSON.parse: он молча портит большие числа (1234567890123456789 → …800).
  // Поэтому свой разбор на токены: они выводятся ровно так, как были написаны, меняются только пробелы.
  const MAX_DEPTH = 200;
  const STRING = /"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
  const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
  const WORD = /true|false|null/y;

  function tokenize(src) {
    const out = [];
    let i = 0;
    const fail = (what) => { throw { pos: i, what }; };
    const space = () => { while (i < src.length && " \t\r\n".includes(src[i])) i++; };
    const take = (re) => {
      re.lastIndex = i;
      const m = re.exec(src);
      if (!m) return false;
      out.push(m[0]);
      i = re.lastIndex;
      return true;
    };
    const punct = (c) => { if (src[i] !== c) return false; out.push(c); i++; return true; };
    function value(depth) {
      if (depth > MAX_DEPTH) fail(`слишком глубокая вложенность (больше ${MAX_DEPTH})`);
      space();
      const c = src[i];
      if (c === "{" || c === "[") {
        const close = c === "{" ? "}" : "]";
        punct(c);
        space();
        if (punct(close)) return;
        for (;;) {
          if (c === "{") {
            space();
            if (src[i] !== '"' || !take(STRING)) fail("ожидался ключ в двойных кавычках");
            space();
            if (!punct(":")) fail("ожидалось двоеточие");
          }
          value(depth + 1);
          space();
          if (punct(close)) return;
          if (!punct(",")) fail(`ожидалась запятая или ${close}`);
        }
      }
      if (c === '"') { if (!take(STRING)) fail("строка не закрыта или в ней недопустимый символ"); return; }
      if (!take(NUMBER) && !take(WORD)) fail(c === undefined ? "текст оборвался, ожидалось значение" : "ожидалось значение");
    }
    value(0);
    space();
    if (i < src.length) fail("лишние символы после конца JSON");
    return out;
  }

  function pretty(tokens) {
    let out = "", depth = 0;
    const nl = () => "\n" + "  ".repeat(depth);
    for (let k = 0; k < tokens.length; k++) {
      const t = tokens[k];
      if (t === "{" || t === "[") {
        const close = t === "{" ? "}" : "]";
        if (tokens[k + 1] === close) { out += t + close; k++; continue; }
        depth++; out += t + nl();
      } else if (t === "}" || t === "]") { depth--; out += nl() + t; }
      else if (t === ",") out += t + nl();
      else if (t === ":") out += ": ";
      else out += t;
    }
    return out;
  }

  function formatJson(src) {
    try {
      const tokens = tokenize(src);
      return { pretty: pretty(tokens), compact: tokens.join("") };
    } catch (e) {
      if (!e || typeof e.pos !== "number") throw e;
      const before = src.slice(0, e.pos).split("\n");
      const line = before.length, col = before[line - 1].length + 1;
      return { error: `Ошибка: строка ${line}, позиция ${col}: ${e.what}.`, pos: e.pos, near: src.slice(Math.max(0, e.pos - 20), e.pos + 20) };
    }
  }

  root.CZText = { diffLines, formatJson, MAX_LINES };
})(globalThis);
