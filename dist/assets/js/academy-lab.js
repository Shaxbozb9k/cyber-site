// Терминал лаборатории: команды выполняет сервер, браузер только показывает вывод.
(() => {
  const box = document.querySelector(".ac-lab");
  if (!box) return;
  const out = box.querySelector(".term-out");
  const form = box.querySelector("form");
  const input = form.querySelector("input");
  const prompt = form.querySelector(".ps1");
  const { lesson, labLang, error, os, exam } = box.dataset;
  // в экзамене можно перейти на другую учётку, поэтому пользователь и машина меняются
  let { user, host, session } = box.dataset;
  const win = os === "windows";
  const homeOf = () => (win ? `C:\\Users\\${user}` : user === "root" ? "/root" : `/home/${user}`);
  const history = [];
  let cwd = homeOf(), at = 0, busy = false;

  const ps = () => {
    if (win) return `PS ${cwd}>`;
    const home = homeOf();
    return `${user}@${host}:${cwd === home ? "~" : cwd.startsWith(home + "/") ? "~" + cwd.slice(home.length) : cwd}${user === "root" ? "#" : "$"}`;
  };
  const print = (text, cls) => {
    const d = document.createElement("div");
    d.className = cls ? `ln ${cls}` : "ln";
    d.textContent = text;
    out.append(d);
    out.scrollTop = out.scrollHeight;
  };
  prompt.textContent = ps();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const cmd = input.value.trim();
    if (!cmd || busy) return;
    input.value = "";
    history.push(cmd);
    at = history.length;
    print(`${ps()} ${cmd}`, "cmd");
    if (cmd === "clear" || (win && cmd.toLowerCase() === "cls")) { out.textContent = ""; return; }
    if (cmd === "history") { print(history.map((c, i) => `${i + 1}  ${c}`).join("\n")); return; }
    busy = true;
    try {
      const data = await send(cmd);
      cwd = data.cwd;
      if (data.session) ({ session, user, host } = data);
      if (data.out) print(data.out);
    } catch (_) {
      print(error, "err");
    }
    busy = false;
    prompt.textContent = ps();
  });

  // один запрос к терминалу: и для команды, и для подсказки имён по Tab
  const send = async (cmd) => {
    const body = exam ? { action: "cmd", track: exam, session, lang: labLang, cmd, cwd } : { slug: lesson, lang: labLang, cmd, cwd };
    const res = await fetch(exam ? "/api/exam" : "/api/lab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error);
    return data;
  };

  // ---------- Tab, как в Kali: дописывает команду, файл или папку ----------
  const COMMANDS = (win
    ? "cat cd cls dir echo findstr Get-ChildItem Get-Content Get-FileHash Get-Location Get-Process help history hostname ipconfig ls more net netstat reg Select-String Set-Location tasklist type whoami"
    : "apt base64 cat cd clear crontab cut dpkg echo file find grep head help history id ip journalctl last lastb less ls man more ps pwd rev sha256sum sort ss stat sudo systemctl tail uname uniq wc whoami xxd zgrep").split(" ");
  const starts = (name, part) => (win ? name.toLowerCase().startsWith(part.toLowerCase()) : name.startsWith(part));

  // имена в папке берутся из обычного вывода ls / dir: отдельного запроса на сервере нет
  async function names(dir) {
    const path = dir ? ` "${dir}"` : "";
    const data = await send(win ? `dir -Force${path}` : `ls -a -l${path}`);
    const line = win ? /^(d-|-a)(?:h |  )  (.+)$/ : /^([-dl])[-rwxsStT]{9} \S+ +\d+ (.+)$/;
    return (data.out || "").split("\n").map((l) => line.exec(l)).filter(Boolean).map((m) => ({ name: m[2], dir: m[1].startsWith("d") }));
  }

  async function complete() {
    const before = input.value, end = input.selectionStart ?? before.length;
    const left = before.slice(0, end);
    const word = /(?:"[^"]*|[^\s|"]*)$/.exec(left)[0];
    const head = left.slice(0, left.length - word.length);
    const part = word.replace(/^"/, "");
    const command = /(^|\|)\s*(sudo\s+)?$/.test(head) && !/[\\/]/.test(part);
    let dir = "", base = part, found;
    if (command) {
      found = COMMANDS.filter((c) => starts(c, part)).map((name) => ({ name }));
    } else {
      const cut = Math.max(part.lastIndexOf("/"), win ? part.lastIndexOf("\\") : -1) + 1;
      dir = part.slice(0, cut);
      base = part.slice(cut);
      found = (await names(dir)).filter((x) => starts(x.name, base) && x.name !== "." && x.name !== ".." && (base.startsWith(".") || !x.name.startsWith(".")));
    }
    if (input.value !== before || !found.length) return; // пока ждали ответ, человек набрал другое
    let text = found[0].name;
    for (const { name } of found) while (!starts(name, text)) text = text.slice(0, -1);
    const one = found.length === 1;
    if (!one && text.length <= base.length) {
      print(`${ps()} ${before}`, "cmd");
      print(found.map((x) => x.name + (x.dir ? (win ? "\\" : "/") : "")).join("  "));
      return;
    }
    let full = dir + text;
    const quoted = word.startsWith('"') || full.includes(" ");
    if (quoted) full = `"${full}`;
    if (one) full += found[0].dir ? (win ? "\\" : "/") : `${quoted ? '"' : ""} `;
    input.value = head + full + before.slice(end);
    input.setSelectionRange(head.length + full.length, head.length + full.length);
  }

  input.addEventListener("keydown", async (e) => {
    // пустая строка и Shift+Tab оставляют обычный переход по странице
    if (e.key !== "Tab" || e.shiftKey || !input.value.trim()) return;
    e.preventDefault();
    if (busy) return;
    busy = true;
    try { await complete(); } catch (_) { print(error, "err"); }
    busy = false;
  });

  input.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    at = Math.max(0, Math.min(history.length, at + (e.key === "ArrowUp" ? -1 : 1)));
    input.value = history[at] || "";
  });
})();
