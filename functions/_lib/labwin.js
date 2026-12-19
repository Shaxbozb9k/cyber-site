// Учебный терминал Windows (PowerShell и CMD). Как и labshell.js, ничего не запускает:
// читает описание лаборатории. Имена команд и пути не зависят от регистра.
import { say } from "./labtext.js";

const HELP = "команды: cd, dir (ls, Get-ChildItem) [-Force | /a], type (cat, Get-Content), findstr, Select-String, Get-FileHash, whoami, hostname, cls\nкоманды из урока (Get-Process, netstat -ano, net user, reg query и другие) тоже работают";
const MAX_OUT = 8000;
const squash = (s) => s.toLowerCase().replace(/[\s'"]/g, "");

export function runWin(lab, cwdIn, line, lang = "ru") {
  const user = lab.user || "student";
  const home = `C:\\Users\\${user}`;
  const files = new Map(), dirs = new Map([["c:\\", { path: "C:\\" }]]);
  const parent = (p) => p.slice(0, p.lastIndexOf("\\")).replace(/^([A-Za-z]:)$/, "$1\\");
  for (const [path, v] of Object.entries(lab.files || {})) {
    const node = { ...(typeof v === "string" ? { c: v } : v), path };
    files.set(path.toLowerCase(), node);
    for (let d = parent(path); d && !dirs.has(d.toLowerCase()); d = parent(d)) dirs.set(d.toLowerCase(), { path: d, h: lab.hidden?.includes(d) });
  }
  if (!dirs.has(home.toLowerCase())) for (let d = home; !dirs.has(d.toLowerCase()); d = parent(d)) dirs.set(d.toLowerCase(), { path: d });

  let cwd = dirs.get(String(cwdIn || "").toLowerCase())?.path || home;
  const abs = (p) => {
    let s = String(p).replace(/\//g, "\\").replace(/^~/, home).replace(/^\$env:userprofile|^%userprofile%/i, home)
      .replace(/^\$env:appdata|^%appdata%/i, `${home}\\AppData\\Roaming`).replace(/^\$env:temp|^%temp%/i, `${home}\\AppData\\Local\\Temp`);
    if (!/^[a-z]:/i.test(s)) s = s.startsWith("\\") ? `C:${s}` : `${cwd}\\${s}`;
    const out = [];
    for (const part of s.slice(2).split("\\")) {
      if (part === "..") out.pop();
      else if (part && part !== ".") out.push(part);
    }
    return `C:\\${out.join("\\")}`;
  };
  function read(path) {
    const n = files.get(abs(path).toLowerCase());
    if (!n) throw `${path}: файл не найден`;
    if (n.root && !lab.admin) throw `${path}: отказано в доступе`;
    return n.c || "";
  }
  const match = (text, pattern, invert) => text.replace(/\n$/, "").split("\n").filter((l) => l.toLowerCase().includes(pattern.toLowerCase()) !== invert).join("\n");

  function exec(stage, stdin) {
    // готовый вывод из лаборатории: пробелы, кавычки и регистр не важны
    const key = squash(stage);
    for (const [k, v] of Object.entries(lab.out || {})) if (squash(k) === key) return v;
    const b64 = /frombase64string\(['"]?([A-Za-z0-9+/=]+)['"]?\)/i.exec(stage);
    if (b64) {
      try { return atob(b64[1]).replace(/\0/g, ""); } catch (_) { throw "это не Base64"; }
    }
    const argv = (stage.match(/"[^"]*"|'[^']*'|\S+/g) || []).map((a) => a.replace(/^["']|["']$/g, ""));
    const cmd = (argv[0] || "").toLowerCase();
    const args = argv.slice(1);
    const has = (re) => args.some((a) => re.test(a));
    const plain = args.filter((a) => !/^-[a-z]+$/i.test(a) && !/^\/[a-z?](:[a-z-]*)?$/i.test(a));
    switch (cmd) {
      case "help": return say(lang, HELP);
      case "whoami": return `${(lab.host || "LAB").toLowerCase()}\\${user.toLowerCase()}`;
      case "hostname": return lab.host || "LAB";
      case "pwd": case "get-location": return cwd;
      case "echo": case "write-output": return args.join(" ");
      case "cd": case "set-location": case "chdir": {
        const d = dirs.get(abs(plain[0] || home).toLowerCase());
        if (!d) throw `${plain[0]}: папка не найдена`;
        cwd = d.path;
        return "";
      }
      case "dir": case "ls": case "gci": case "get-childitem": {
        const all = has(/^-fo/i) || has(/^\/a/i) || has(/^-hidden$/i);
        const at = abs(plain[0] || ".").toLowerCase().replace(/\\$/, "");
        if (!dirs.has(at) && !dirs.has(`${at}\\`)) return files.has(at) ? files.get(at).path : (() => { throw `${plain[0]}: путь не найден`; })();
        const inside = (map, mark) => [...map.values()].filter((n) => n.path.length > 3 && parent(n.path).replace(/\\$/, "").toLowerCase() === at && (all || !n.h))
          .map((n) => `${mark}${n.h ? "h " : "  "}  ${n.path.slice(n.path.lastIndexOf("\\") + 1)}`);
        return [...inside(dirs, "d-"), ...inside(files, "-a")].join("\n");
      }
      case "type": case "cat": case "gc": case "get-content": case "more":
        return plain.length ? plain.map(read).join("\n") : stdin;
      case "findstr": {
        const [pattern, ...rest] = plain;
        if (pattern === undefined) throw "использование: findstr слово файл";
        return match(rest.length ? rest.map(read).join("\n") : stdin, pattern, has(/^\/v$/i));
      }
      case "select-string": case "sls": {
        const value = (name) => { const i = args.findIndex((a) => a.toLowerCase() === name); return i >= 0 ? args[i + 1] : null; };
        const rest = args.filter((a, i) => !a.startsWith("-") && !/^-(pattern|path)$/i.test(args[i - 1] || ""));
        const pattern = value("-pattern") ?? rest.shift();
        const file = value("-path") ?? rest.shift();
        if (!pattern) throw "использование: Select-String -Pattern слово -Path файл";
        return match(file ? read(file) : stdin, pattern, false);
      }
      case "get-filehash": return plain.map((f) => { read(f); return `SHA256  9F2C1E7A0B4D5C6E8F1A2B3C4D5E6F708192A3B4C5D6E7F8091A2B3C4D5E6F70  ${abs(f)}`; }).join("\n");
      case "format-list": case "fl": case "format-table": case "ft": return stdin;
      default: throw `${argv[0]}: команда не найдена (набери help)`;
    }
  }

  try {
    // сначала вся строка целиком: в ней могут быть «|» внутри выражения
    const whole = Object.entries(lab.out || {}).find(([k]) => squash(k) === squash(line));
    let out = "";
    if (whole) out = whole[1];
    else {
      const stages = line.match(/(?:"[^"]*"|'[^']*'|[^|"'])+/g) || [];
      if (stages.length > 5) throw "слишком длинный конвейер";
      for (const s of stages) out = exec(s.trim(), out);
    }
    return { out: out.slice(0, MAX_OUT), cwd, ok: true };
  } catch (e) {
    if (typeof e !== "string") throw e;
    return { out: say(lang, e), cwd, ok: false };
  }
}
