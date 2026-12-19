// Терминал лаборатории: команды выполняет сервер, браузер только показывает вывод.
(() => {
  const box = document.querySelector(".ac-lab");
  if (!box) return;
  const out = box.querySelector(".term-out");
  const form = box.querySelector("form");
  const input = form.querySelector("input");
  const prompt = form.querySelector(".ps1");
  const { lesson, labLang, user, host, error, os } = box.dataset;
  const win = os === "windows";
  const home = win ? `C:\\Users\\${user}` : user === "root" ? "/root" : `/home/${user}`;
  const history = [];
  let cwd = home, at = 0, busy = false;

  const ps = () => win ? `PS ${cwd}>` : `${user}@${host}:${cwd === home ? "~" : cwd.startsWith(home + "/") ? "~" + cwd.slice(home.length) : cwd}${user === "root" ? "#" : "$"}`;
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
      const res = await fetch("/api/lab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: lesson, lang: labLang, cmd, cwd }) });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error);
      cwd = data.cwd;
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
