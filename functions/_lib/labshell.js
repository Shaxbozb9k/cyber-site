// Учебный терминал академии. Настоящих команд сервер не запускает: всё читается из описания лаборатории
// (блок [lab] урока в базе). Файлы с флагами остаются на сервере, в браузер уходит только вывод команды.
import { say } from "./labtext.js";

const DOC = {
  help: "команды: ls cd pwd cat head tail grep find file stat sha256sum wc sort uniq cut rev xxd base64 echo whoami id uname history man clear\nсистема: sudo ps ss ip journalctl last lastb crontab systemctl dpkg apt",
  ls: "ls [-a] [-l] [путь] — список файлов (-a со скрытыми, -l подробно)",
  cd: "cd [путь] — перейти в папку (cd .. выше, cd ~ домой)",
  cat: "cat файл — показать файл",
  grep: "grep [-i -c -n -v -r -o -E] шаблон файл — найти строки",
  find: "find [путь] [-name шаблон] [-type f|d] [-perm -4000|-o+w]",
  base64: "base64 -d [файл] — раскодировать Base64",
  cut: "cut -d разделитель -f номера [файл] — вырезать поля",
  rev: "rev [файл] — перевернуть каждую строку",
  xxd: "xxd -p [файл] — в шестнадцатеричный вид; xxd -r -p — обратно",
};
const MAX_OUT = 8000;

const norm = (path) => {
  const out = [];
  for (const part of path.split("/")) {
    if (part === "..") out.pop();
    else if (part && part !== ".") out.push(part);
  }
  return "/" + out.join("/");
};

// Дерево: файлы заданы полными путями, папки выводятся из них.
function tree(lab) {
  const nodes = new Map([["/", { dir: true }]]);
  const addDirs = (p) => {
    for (let d = p.slice(0, p.lastIndexOf("/")) || "/"; !nodes.has(d); d = d.slice(0, d.lastIndexOf("/")) || "/") nodes.set(d, { dir: true });
  };
  for (const [p, v] of Object.entries(lab.files || {})) {
    const node = typeof v === "string" ? { c: v } : { ...v };
    if (p.endsWith("/")) { node.dir = true; }
    const path = norm(p);
    nodes.set(path, node);
    addDirs(path);
  }
  return nodes;
}

// Разбор строки: кавычки, конвейер «|», перенаправление ошибок отбрасывается.
export function parseLine(line) {
  const stages = [[]];
  const re = /"([^"]*)"|'([^']*)'|(\|)|([^\s|"']+)/g;
  let m;
  while ((m = re.exec(line))) {
    if (m[3]) stages.push([]);
    else if (m[4] !== "2>/dev/null") stages[stages.length - 1].push(m[1] ?? m[2] ?? m[4]);
  }
  return stages.filter((s) => s.length);
}

const glob = (pattern) => new RegExp("^" + pattern.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$");

// Шаблон от пользователя: вложенные повторы отклоняются, чтобы поиск не зависал.
function matcher(pattern, flags, extended) {
  if (pattern.length > 80) throw "шаблон слишком длинный";
  if (!extended) return new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), flags);
  if (/[*+}]\)?[*+{]/.test(pattern) || /\([^)]*[*+|][^)]*\)[*+{]/.test(pattern)) throw "слишком сложный шаблон";
  try { return new RegExp(pattern, flags); } catch (_) { throw "неверный шаблон"; }
}

const flagsOf = (args) => ({
  flags: new Set(args.filter((a) => /^-[a-zA-Z]+$/.test(a)).flatMap((a) => [...a.slice(1)])),
  rest: args.filter((a) => !/^-[a-zA-Z0-9]+$/.test(a)),
});

export function runLine(lab, cwdIn, line, lang = "ru") {
  const nodes = tree(lab);
  const user = lab.user || "student";
  const home = user === "root" ? "/root" : `/home/${user}`;
  let cwd = nodes.get(norm(cwdIn || home))?.dir ? norm(cwdIn || home) : home;
  const abs = (p) => norm(p === "~" || p.startsWith("~/") ? home + p.slice(1) : p.startsWith("/") ? p : `${cwd}/${p}`);
  const mode = (n) => n.m || (n.dir ? "drwxr-xr-x" : "-rw-r--r--");
  const owner = (n) => n.o || "root";

  function node(path, root) {
    const n = nodes.get(abs(path));
    if (!n) throw `${path}: нет такого файла или каталога`;
    if (n.root && !root) throw `${path}: отказано в доступе`;
    return n;
  }
  function read(path, root) {
    const n = node(path, root);
    if (n.dir) throw `${path}: это каталог`;
    return n.c || "";
  }
  const children = (dir) => [...nodes.keys()].filter((k) => k !== "/" && (k.slice(0, k.lastIndexOf("/")) || "/") === dir).sort();
  const input = (files, stdin, root) => (files.length ? files.map((f) => read(f, root)).join("\n") : stdin);
  const lines = (s) => (s ? s.replace(/\n$/, "").split("\n") : []);

  function exec(argv, stdin, root) {
    let [cmd, ...args] = argv;
    if (cmd === "sudo") {
      if (!lab.sudo) throw `${user} отсутствует в файле sudoers`;
      if (args[0] === "-l") return say(lang, `${user} может выполнять через sudo: (ALL) ALL`);
      return exec(args, stdin, true);
    }
    const full = argv.join(" ");
    // готовый вывод команды, заданный в лаборатории (ps, ss, journalctl и другие)
    const fixed = lab.out?.[full];
    if (fixed !== undefined) {
      if (lab.rootOnly?.includes(full) && !root) throw "отказано в доступе (нужен sudo)";
      return fixed;
    }
    const { flags, rest } = flagsOf(args);
    switch (cmd) {
      case "help": return say(lang, DOC.help);
      case "man": return say(lang, DOC[rest[0]] || `нет справки для ${rest[0] || "?"}; набери help`);
      case "pwd": return cwd;
      case "whoami": return root ? "root" : user;
      case "id": return root || user === "root" ? "uid=0(root) gid=0(root) groups=0(root)" : `uid=1000(${user}) gid=1000(${user}) groups=1000(${user})${lab.sudo ? ",27(sudo)" : ""}`;
      case "uname": return flags.has("a") ? `Linux ${lab.host || "lab"} 6.8.0-40-generic x86_64 GNU/Linux` : flags.has("r") ? "6.8.0-40-generic" : "Linux";
      case "echo": return args.join(" ").replace(/\$USER/g, user).replace(/\$SHELL/g, "/bin/bash").replace(/\$HOME/g, home);
      case "cd": {
        const to = abs(rest[0] || "~");
        const n = node(rest[0] || "~", root);
        if (!n.dir) throw `${rest[0]}: это не каталог`;
        cwd = to;
        return "";
      }
      case "ls": {
        const target = rest[0] || ".";
        const n = node(target, root);
        const names = n.dir ? children(abs(target)) : [abs(target)];
        const all = flags.has("a");
        const shown = names.filter((k) => all || !k.slice(k.lastIndexOf("/") + 1).startsWith("."));
        const label = (k) => (n.dir ? k.slice(k.lastIndexOf("/") + 1) : target);
        if (!flags.has("l")) return shown.map(label).join("  ");
        return shown.map((k) => { const x = nodes.get(k); return `${mode(x)} ${owner(x)} ${String((x.c || "").length || 4096).padStart(5)} ${label(k)}`; }).join("\n");
      }
      case "cat": case "less": case "more": {
        if (!rest.length) return stdin;
        return rest.map((f) => read(f, root)).join("\n");
      }
      case "head": case "tail": {
        const nAt = args.indexOf("-n");
        const count = nAt >= 0 ? Math.abs(parseInt(args[nAt + 1], 10)) || 10 : 10;
        const all = lines(input(rest.filter((a) => nAt < 0 || a !== args[nAt + 1]), stdin, root));
        return (cmd === "head" ? all.slice(0, count) : all.slice(-count)).join("\n");
      }
      case "grep": case "zgrep": {
        const [pattern, ...files] = rest;
        if (pattern === undefined) throw "использование: grep шаблон файл";
        const re = matcher(pattern, flags.has("i") ? "i" : "", flags.has("E"));
        let sources = files.map((f) => [f, null]);
        if (flags.has("r") && files.length) {
          sources = files.flatMap((f) => { const base = abs(f); node(f, root); return [...nodes.entries()].filter(([k, v]) => !v.dir && (k === base || k.startsWith(base === "/" ? "/" : base + "/")) && (!v.root || root)).map(([k]) => [k, null]); });
        }
        const many = sources.length > 1 || flags.has("r");
        const found = (sources.length ? sources : [[null, null]]).flatMap(([f]) => {
          const hits = lines(f === null ? stdin : read(f, root)).map((l, i) => [l, i]).filter(([l]) => re.test(l) !== flags.has("v"));
          const prefix = many ? `${f}:` : "";
          if (flags.has("c")) return [`${prefix}${hits.length}`];
          if (flags.has("o")) return hits.flatMap(([l]) => (l.match(new RegExp(re.source, re.flags + "g")) || []).map((x) => prefix + x));
          return hits.map(([l, i]) => prefix + (flags.has("n") ? `${i + 1}:` : "") + l);
        });
        return found.join("\n");
      }
      case "find": {
        const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
        const start = args[0] && !args[0].startsWith("-") ? args[0] : ".";
        node(start, root);
        const base = abs(start);
        const name = opt("-name") && glob(opt("-name")), type = opt("-type"), perm = opt("-perm");
        return [...nodes.entries()].filter(([k, v]) => (k === base || k.startsWith(base === "/" ? "/" : base + "/"))
          && (!name || name.test(k.slice(k.lastIndexOf("/") + 1)))
          && (!type || (type === "d") === !!v.dir)
          && (perm !== "-4000" || mode(v)[3].toLowerCase() === "s")
          && (perm !== "-o+w" || mode(v)[8] === "w")).map(([k]) => k).sort().join("\n");
      }
      case "file": return rest.map((f) => { const n = node(f, root); return `${f}: ${n.dir ? "directory" : n.type || "ASCII text"}`; }).join("\n");
      case "stat": return rest.map((f) => { const n = node(f, root); return `  File: ${f}\n  Size: ${(n.c || "").length}\nAccess: (${mode(n)})  Owner: ${owner(n)}\nModify: ${n.t || "2026-12-19 02:14:07"}`; }).join("\n");
      case "sha256sum": return rest.map((f) => { read(f, root); return `${node(f, root).sha || "9f2c1e7a0b4d5c6e8f1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f70"}  ${f}`; }).join("\n");
      case "wc": {
        const text = input(rest, stdin, root);
        return flags.has("l") ? String(lines(text).length) : `${lines(text).length} ${text.split(/\s+/).filter(Boolean).length} ${text.length}`;
      }
      case "sort": {
        const all = lines(input(rest, stdin, root));
        all.sort(flags.has("n") ? (a, b) => parseFloat(a) - parseFloat(b) : (a, b) => a.localeCompare(b));
        return (flags.has("r") ? all.reverse() : all).join("\n");
      }
      case "uniq": {
        const groups = [];
        for (const l of lines(input(rest, stdin, root))) {
          const last = groups[groups.length - 1];
          if (last && last[0] === l) last[1]++;
          else groups.push([l, 1]);
        }
        const kept = flags.has("u") ? groups.filter(([, n]) => n === 1) : groups;
        return kept.map(([l, n]) => (flags.has("c") ? `${String(n).padStart(7)} ${l}` : l)).join("\n");
      }
      case "cut": {
        let sep = "\t", spec = "";
        const files = [];
        for (let i = 0; i < args.length; i++) {
          const a = args[i];
          if (a.startsWith("-d")) sep = a.length > 2 ? a.slice(2) : args[++i] || "\t";
          else if (a.startsWith("-f")) spec = a.length > 2 ? a.slice(2) : args[++i] || "";
          else files.push(a);
        }
        if (!/^(\d*-?\d*)(,\d*-?\d*)*$/.test(spec) || !spec) throw "использование: cut -d разделитель -f номера файл";
        const ranges = spec.split(",").map((r) => { const [from, to] = r.split("-"); return [Number(from) || 1, to === undefined ? Number(from) : Number(to) || Infinity]; });
        return lines(input(files, stdin, root)).map((l) => {
          if (!l.includes(sep)) return l;
          return l.split(sep).filter((_, i) => ranges.some(([from, to]) => i + 1 >= from && i + 1 <= to)).join(sep);
        }).join("\n");
      }
      case "rev": return lines(input(rest, stdin, root)).map((l) => [...l].reverse().join("")).join("\n");
      case "xxd": {
        const data = input(rest, stdin, root);
        if (!flags.has("p")) throw "здесь поддерживается только xxd -p и xxd -r -p";
        if (!flags.has("r")) return Array.from(data, (ch) => (ch.charCodeAt(0) & 255).toString(16).padStart(2, "0")).join("");
        const hex = data.replace(/\s+/g, "");
        if (!/^([0-9a-fA-F]{2})*$/.test(hex)) throw "это не шестнадцатеричная строка";
        return (hex.match(/../g) || []).map((b) => String.fromCharCode(parseInt(b, 16))).join("");
      }
      case "base64": {
        if (!flags.has("d")) throw "здесь поддерживается только base64 -d";
        try { return atob(input(rest, stdin, root).trim()); } catch (_) { throw "это не Base64"; }
      }
      default: throw `${cmd}: команда не найдена (набери help)`;
    }
  }

  try {
    const stages = parseLine(line);
    let out = "";
    if (stages.length > 6) throw "слишком длинный конвейер";
    for (const argv of stages) out = exec(argv, out, user === "root");
    return { out: out.slice(0, MAX_OUT), cwd, ok: true };
  } catch (e) {
    if (typeof e !== "string") throw e;
    return { out: say(lang, e), cwd, ok: false };
  }
}
