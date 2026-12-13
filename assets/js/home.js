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

  function line(text, cls) {
    const d = document.createElement("div");
    d.className = "ln" + (cls ? " " + cls : "");
    d.textContent = text;
    out.appendChild(d);
    out.scrollTop = out.scrollHeight;
    return d;
  }
  async function typeLine(text, cls) {
    if (reduce) { line(text, cls); return; }
    const d = line("", cls);
    for (const ch of text) {
      d.textContent += ch;
      await sleep(16);
    }
  }

  const SECTIONS = [
    ["blog", "/blog", "статьи и разборы задач"],
    ["decode", "/decode", "CYPHERN: кодирование, шифры, хеши"],
    ["portfolio", "/portfolio", "обо мне и связь"],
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
      for (const [n, , d] of SECTIONS) line(`  ${pad(n, 12)}${d}`);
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
  COMMANDS.tools = () => go("/decode");
  COMMANDS.lab = () => go("/decode");
  COMMANDS.cyphern = () => go("/decode");
  COMMANDS.about = () => go("/portfolio");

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
    if (e.key === "ArrowUp" && history.length) {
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

  // Демонстрация в строке ввода: команда набирается целиком, держится пару секунд, стирается по букве, потом следующая.
  // Это только показ: команда не выполняется. Стоит кликнуть в поле, как демо останавливается и поле очищается.
  const DEMOS = ["help", "ls", "whoami", "hash привет", "b64 CyberZen", "rot13 Hello", "cyphern", "blog"];
  let demoText = "";                 // что сейчас показывает демо (пусто, если демо молчит)
  let userTook = false;              // человек взял управление на себя
  const setDemo = (v) => { demoText = v; input.value = v; };
  const stopDemo = () => { if (demoText) setDemo(""); userTook = true; };
  input.addEventListener("focus", stopDemo);
  input.addEventListener("input", () => { userTook = true; demoText = ""; });
  input.addEventListener("blur", () => { if (input.value === "") userTook = false; });
  async function demoLoop() {
    let i = 0;
    input.placeholder = "";
    for (;;) {
      if (userTook || document.hidden || busy) { await sleep(500); continue; }
      const cmd = DEMOS[i++ % DEMOS.length];
      if (reduce) {
        setDemo(cmd);
        for (let k = 0; k < 8 && !userTook; k++) await sleep(500);
        if (!userTook) setDemo("");
        continue;
      }
      for (let n = 1; n <= cmd.length && !userTook; n++) { setDemo(cmd.slice(0, n)); await sleep(110); }
      for (let k = 0; k < 14 && !userTook; k++) await sleep(150);          // держим полную команду около 2 секунд
      for (let n = cmd.length - 1; n >= 0 && !userTook; n--) { setDemo(cmd.slice(0, n)); await sleep(45); }
      for (let k = 0; k < 4 && !userTook; k++) await sleep(100);
    }
  }
})();
