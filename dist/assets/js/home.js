// Терминал на главной: печатает подсказку и понимает несколько команд.
// Вывод строится только через textContent. Ничего не отправляется на сервер.
(() => {
  const out = document.getElementById("term-out");
  const form = document.getElementById("term-form");
  const input = document.getElementById("term-in");
  if (!out || !form || !input) return;

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const history = [];
  let hpos = 0;
  let busy = false;

  const tr = (s) => (window.CZtr ? window.CZtr(s) : s);
  function line(text, cls) {
    const d = document.createElement("div");
    d.className = "ln" + (cls ? " " + cls : "");
    d.textContent = text;
    out.appendChild(d);
    out.scrollTop = out.scrollHeight;
    return d;
  }
  async function typeLine(text, cls) {
    text = tr(text);
    if (reduce) { line(text, cls); return; }
    const d = line("", cls);
    for (const ch of text) {
      d.textContent += ch;
      await sleep(16);
    }
  }

  const SECTIONS = [
    ["blog", "/blog", "статьи и разборы задач"],
    ["cyphern", "/cyphern", "CYPHERN: кодирование, шифры, хеши"],
    ["contact", "/contact", "написать автору"],
  ];
  const pad = (s, n) => s + " ".repeat(Math.max(1, n - s.length));

  const bytesToB64 = (bytes) => { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); };
  const rot13 = (s) => s.replace(/[a-z]/gi, (c) => {
    const base = c <= "Z" ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
  });

  function go(path) {
    line(`открываю ${path}`, "dim");
    setTimeout(() => location.assign(path), 350);
  }

  const COMMANDS = {
    help() {
      line("команды:");
      for (const [n, , d] of SECTIONS) line(`  ${pad(n, 12)}${tr(d)}`);
      line(`  ${pad("whoami", 12)}кто ты для сайта`);
      line(`  ${pad("hash <текст>", 12)}SHA-256 строки`);
      line(`  ${pad("b64 <текст>", 12)}строка в Base64`);
      line(`  ${pad("rot13 <текст>", 12)}шифр ROT13`);
      line(`  ${pad("clear", 12)}очистить экран`);
    },
    ls() { for (const [n, p] of SECTIONS) line(`${pad(n + "/", 12)}${p}`); },
    whoami() { line("гость. Тебя никто не отслеживает: терминал работает только в этой вкладке."); },
    clear() { out.replaceChildren(); },
    async hash(arg) {
      if (!arg) return line("пример: hash привет", "err");
      if (!(window.crypto && crypto.subtle)) return line("в этом браузере нет crypto.subtle", "err");
      const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(arg));
      line([...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join(""));
    },
    b64(arg) {
      if (!arg) return line("пример: b64 привет", "err");
      line(bytesToB64(new TextEncoder().encode(arg)));
    },
    rot13(arg) {
      if (!arg) return line("пример: rot13 Hello", "err");
      line(rot13(arg));
    },
  };
  for (const [name, path] of SECTIONS) COMMANDS[name] = () => go(path);
  COMMANDS.tools = () => go("/cyphern");
  COMMANDS.lab = () => go("/cyphern");
  COMMANDS.decode = () => go("/cyphern");
  COMMANDS.about = () => go("/contact");

  async function run(raw) {
    const text = raw.trim();
    if (!text) return;
    const cmd = text.split(/\s+/)[0];
    const arg = text.slice(cmd.length).trim();
    const fn = Object.prototype.hasOwnProperty.call(COMMANDS, cmd.toLowerCase()) ? COMMANDS[cmd.toLowerCase()] : null;
    if (!fn) { line(`команда не найдена: ${cmd}. Набери help`, "err"); return; }
    await fn(arg);
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (busy) return;
    const value = input.value;
    input.value = "";
    if (value.trim()) { history.push(value); hpos = history.length; }
    line("$ " + value, "cmd");
    busy = true;
    try { await run(value); } finally { busy = false; }
  });
  input.addEventListener("keydown", (e) => {
    // Tab дописывает команду, как в Kali; на пустой строке остаётся обычный переход по странице
    if (e.key === "Tab" && !e.shiftKey && /^\S+$/.test(input.value)) {
      const found = Object.keys(COMMANDS).filter((c) => c.startsWith(input.value.toLowerCase()));
      if (!found.length) return;
      e.preventDefault();
      if (found.length === 1) input.value = `${found[0]} `;
      else line(found.join("  "), "dim");
    } else if (e.key === "ArrowUp" && history.length) {
      e.preventDefault();
      hpos = Math.max(0, hpos - 1);
      input.value = history[hpos];
    } else if (e.key === "ArrowDown" && history.length) {
      e.preventDefault();
      hpos = Math.min(history.length, hpos + 1);
      input.value = history[hpos] || "";
    }
  });

  // Вступление: терминал сам «набирает» help.
  (async () => {
    busy = true;
    await typeLine("CyberZen terminal. Набери help или выбери раздел.", "dim");
    const d = line("$ ", "cmd");
    const cmd = "help";
    if (reduce) { d.textContent += cmd; } else {
      await sleep(350);
      for (const ch of cmd) { d.textContent += ch; await sleep(90); }
      await sleep(250);
    }
    COMMANDS.help();
    busy = false;
    demoLoop();
  })();

  // Демо идёт и при включённом «уменьшить анимацию» в системе: это короткая подсказка в одной строке, а не движение по странице.
  // Демонстрация в строке ввода: команду «набирает живой человек» (неровный ритм, паузы между словами), держит, потом стирает по словам.
  // Курсор мигает всё время. Это только показ: команда не выполняется. Клик в поле останавливает демо и очищает поле.
  // соседние команды начинаются одинаково: при смене стирается только отличающийся хвост (по словам), начало остаётся
  const DEMOS = ["help", "hash zero trust", "hash zero day", tr("hash привет мир"), tr("b64 привет мир"), "b64 CyberZen", "rot13 CyberZen", "rot13 Hello world", "ls", "whoami", "cyphern"];
  const CARET = "\u258D";
  let demoText = "";                 // что сейчас показывает демо вместе с курсором (пусто, если демо молчит)
  let userTook = false;              // человек взял управление на себя
  let caretOn = true, shown = "", blink = 0;
  const render = () => { demoText = shown + (caretOn ? CARET : "\u2002"); input.value = demoText; };
  // любое «нажатие» делает курсор сплошным и перезапускает мигание, как в настоящем поле
  const touch = (text) => {
    shown = text; caretOn = true; render();
    clearInterval(blink);
    blink = setInterval(() => { if (userTook) return; caretOn = !caretOn; render(); }, 530);
  };
  const clearDemo = () => { clearInterval(blink); shown = ""; demoText = ""; };
  const stopDemo = () => { if (demoText) { clearDemo(); input.value = ""; } userTook = true; };
  input.addEventListener("focus", stopDemo);
  input.addEventListener("input", () => { userTook = true; clearDemo(); });
  input.addEventListener("blur", () => { if (input.value === "") userTook = false; });
  const rnd = (a, b) => a + Math.random() * (b - a);
  // ждёт, но прерывается, если человек взял управление
  const hold = async (ms) => { for (let t = 0; t < ms && !userTook; t += 50) await sleep(50); };

  // общее начало двух команд по целым словам, вместе с пробелом после него: "hash zero trust" и "hash zero day" дают "hash zero "
  const commonHead = (a, b) => {
    const x = a.split(" "), y = b.split(" ");
    let n = 0;
    while (n < x.length && n < y.length && x[n] === y[n] && (n < x.length - 1 || n < y.length - 1)) n++;
    return n ? y.slice(0, n).join(" ") + " " : "";
  };
  // стирает текст до head: внутри слова быстрые «бекспейсы», между словами пауза
  async function eraseTo(text, head) {
    while (text.length > head.length && !userTook) {
      text = text.slice(0, -1);
      touch(text);
      await hold(text === "" || text.endsWith(" ") ? rnd(260, 420) : 42);
    }
    return text;
  }
  // печатает хвост «как человек»: у каждой буквы своя скорость, после пробела пауза, иногда задумывается
  async function typeTo(text, full) {
    while (text.length < full.length && !userTook) {
      const ch = full[text.length];
      text += ch;
      touch(text);
      await hold(ch === " " ? rnd(220, 420) : rnd(70, 190) + (Math.random() < 0.08 ? rnd(150, 350) : 0));
    }
    return text;
  }

  async function demoLoop() {
    let i = 0, text = "";
    input.placeholder = "";
    for (;;) {
      if (userTook || document.hidden || busy) { text = ""; await sleep(500); continue; }
      const cmd = DEMOS[i++ % DEMOS.length];
      if (text === "") { touch(""); await hold(700); }               // пустая строка: курсор мигает
      text = await typeTo(await eraseTo(text, commonHead(text, cmd)), cmd);
      await hold(rnd(1800, 2400));                                   // команда набрана, курсор мигает
    }
  }
})();

// Главная: строка «Запустить» открывает CYPHERN с введённым текстом. На сервер ничего не уходит.
(() => {
  const form = document.getElementById("quick-form");
  const input = document.getElementById("quick-in");
  if (!form || !input) return;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    // текст передаётся через память вкладки: в адрес он не попадает
    try { if (input.value) sessionStorage.setItem("cz-text", input.value); } catch (_) { /* память вкладки закрыта: откроется пустой инструмент */ }
    location.href = "/cyphern#enc";
  });
})();
