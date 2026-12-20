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
      const body = exam ? { action: "cmd", track: exam, session, lang: labLang, cmd, cwd } : { slug: lesson, lang: labLang, cmd, cwd };
      const res = await fetch(exam ? "/api/exam" : "/api/lab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error);
      cwd = data.cwd;
      if (data.session) ({ session, user, host } = data);
      if (data.out) print(data.out);
    } catch (_) {
      print(error, "err");
    }
    busy = false;
    prompt.textContent = ps();
  });

  input.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    at = Math.max(0, Math.min(history.length, at + (e.key === "ArrowUp" ? -1 : 1)));
    input.value = history[at] || "";
  });
})();
