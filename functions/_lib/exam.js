// Практический экзамен: доступ, попытки, личные ответы и сертификат. Сам сценарий лежит в таблице exams.
import { sendReport } from "./exambot.js";
import { TRACKS } from "./academy-map.js";
import { splitLesson } from "./academy.js";
import { runLine } from "./labshell.js";

export const HOURS = 6;
// POINTS — цена вопроса по умолчанию; свой вес задаётся полем task.pts (нужно, когда вопросов не 10)
export const POINTS = 10, PASS = 70, REPORT_MIN = 200, REPORT_MAX = 6000;
export const TRIES = 3; // неверных ответов на одно задание
export const WAIT_DAYS = 30; // после каждой второй попытки
export const YEARS = 4;
export const EXAM_TRACKS = ["blue", "red"];

export const now = () => Math.floor(Date.now() / 1000);

export async function examData(env, track) {
  if (!EXAM_TRACKS.includes(track)) return null;
  try {
    const row = await env.DB.prepare("SELECT data FROM exams WHERE track = ?1").bind(track).first();
    return row ? JSON.parse(row.data) : null;
  } catch (_) { return null; /* таблицы ещё нет */ }
}

// ---------- личные значения попытки ----------
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export const newSeed = () => hex(crypto.getRandomValues(new Uint8Array(32)));

// ключ импортируется один раз на расчёт: значений в сценарии десятки, а время процессора на Workers ограничено
async function signer(seed) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(seed), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return async (name) => new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(name)));
}
const int = (d, at = 0) => ((d[at] << 24) | (d[at + 1] << 16) | (d[at + 2] << 8) | d[at + 3]) >>> 0;

// vars: { ИМЯ: { type: "flag" | "password" | "ip" | "int" | "text" | "pick", ... } }
export async function values(seed, data) {
  const out = {}, mixed = new Map();
  const digest = await signer(seed);
  // список перемешивается один раз на попытку
  const shuffled = async (id) => {
    if (!mixed.has(id)) {
      const list = [...data.lists[id]];
      const bytes = await digest(`list:${id}`);
      for (let i = list.length - 1; i > 0; i--) {
        const j = int(bytes, (i * 3) % 28) % (i + 1);
        [list[i], list[j]] = [list[j], list[i]];
      }
      mixed.set(id, list);
    }
    return mixed.get(id);
  };
  for (const [name, v] of Object.entries(data.vars || {})) {
    const d = await digest(`var:${name}`);
    if (v.type === "flag") out[name] = `CZ{${hex(d).slice(0, 32)}}`;
    else if (v.type === "password") out[name] = `Cz-${hex(d).slice(0, 10)}`;
    else if (v.type === "ip") out[name] = `${v.net}.${10 + (int(d) % 200)}`;
    else if (v.type === "int") out[name] = String(v.min + (int(d) % (v.max - v.min + 1)));
    else if (v.type === "text") out[name] = fill(v.value, out); // из уже посчитанных выше
    else if (v.type === "pick") out[name] = (await shuffled(v.list))[v.i || 0]; // i берёт разные элементы без повторов
  }
  return out;
}

// {{ИМЯ}}, {{b64:ИМЯ}}, {{hex:ИМЯ}} и {{rev:ИМЯ}} в любом тексте сценария.
const encode = { "b64:": (v) => btoa(v), "hex:": (v) => Array.from(v, (ch) => ch.charCodeAt(0).toString(16).padStart(2, "0")).join(""), "rev:": (v) => [...v].reverse().join("") };
export const fill = (text, vals) => String(text).replace(/\{\{(b64:|hex:|rev:)?([A-Z0-9_]+)\}\}/g, (m, kind, name) =>
  Object.prototype.hasOwnProperty.call(vals, name) ? (kind ? encode[kind](vals[name]) : vals[name]) : m);

const fillMap = (map, vals) => Object.fromEntries(Object.entries(map || {}).map(([k, v]) => [fill(k, vals), fill(v, vals)]));

// type "set": перечень в любом порядке; "order": перечень по порядку; иначе одно значение.
export const answerOk = (task, answer, vals) => {
  const clean = (s) => String(s).trim().toLowerCase().replace(/\s+/g, " ");
  if (task.type === "set" || task.type === "order") {
    const split = (s) => clean(s).split(/\s*(?:[,;>]|->|→)\s*|\s+/).filter(Boolean);
    const want = [task.answer].flat().map((a) => clean(fill(a, vals))), got = split(answer);
    if (task.type === "set") { want.sort(); got.sort(); }
    return want.length === got.length && want.every((x, i) => x === got[i]);
  }
  return [task.answer].flat().some((a) => clean(fill(a, vals)) === clean(answer));
};

// вес вопроса по умолчанию — POINTS; свой вес задаётся полем task.pts (нужно, когда вопросов не 10)
export const taskPoints = (task) => (Number.isInteger(task?.pts) && task.pts > 0 ? task.pts : POINTS);

// ---------- терминал ----------
// Сценарий состоит из учёток вида user@host. Переход: sshpass -p ПАРОЛЬ ssh user@host, назад: exit.
export async function runExam(env, data, attempt, session, cwd, cmd, lang) {
  const vals = await values(attempt.seed, data);
  const known = JSON.parse(attempt.hosts || "[]");
  const open = new Set([data.start, ...known]);
  const at = open.has(session) && data.hosts[session] ? session : data.start;
  const where = (to) => { const [user, host] = to.split("@"); return { session: to, user, host }; };
  const home = (to) => { const user = to.split("@")[0]; return user === "root" ? "/root" : `/home/${user}`; };
  const move = (to) => ({ out: "", cwd: home(to), ...where(to) });
  const stay = (out) => ({ out, cwd, ...where(at) });
  const line = String(cmd).trim();
  if (line === "exit") return move(data.start);
  const ssh = /^(?:sshpass\s+-p\s*('[^']*'|"[^"]*"|\S+)\s+)?ssh\s+(\S+@\S+)$/.exec(line);
  if (ssh) {
    const to = ssh[2], box = Object.prototype.hasOwnProperty.call(data.hosts, to) ? data.hosts[to] : null;
    if (!box) return stay(`ssh: connect to ${to}: Connection refused`);
    if (!ssh[1]) return stay(`${to}: Permission denied. sshpass -p PASSWORD ssh ${to}`);
    if (!box.password || ssh[1].replace(/^['"]|['"]$/g, "") !== fill(box.password, vals)) return stay(`${to}: Permission denied (password)`);
    if (!open.has(to)) {
      await env.DB.prepare("UPDATE exam_attempts SET hosts = ?2 WHERE id = ?1").bind(attempt.id, JSON.stringify([...known, to])).run();
    }
    return move(to);
  }
  const box = data.hosts[at];
  const lab = { ...where(at), files: fillMap(box.files, vals), out: fillMap(box.out, vals), sudo: false };
  return { ...runLine(lab, cwd, cmd, lang), ...where(at) };
}

// ---------- допуск и попытки ----------
// Сколько заданий направления решено из всех опубликованных.
export async function courseProgress(env, uid, track) {
  // коды берутся из карты: в Blue team есть уроки без приставки b (phishing, network и другие)
  // допуск к экзамену Blue team по-прежнему включает раздел «Фундамент»
  const need = track === "blue" ? ["base", "blue"] : [track];
  const ids = TRACKS.filter((t) => need.includes(t.id)).flatMap((t) => t.levels).flatMap((l) => l.lessons).map((x) => x.id);
  const { results: rows } = await env.DB.prepare("SELECT slug, body FROM lessons WHERE published = 1 AND slug IN (SELECT value FROM json_each(?1)) GROUP BY slug").bind(JSON.stringify(ids)).all();
  const totals = new Map(rows.map((r) => [r.slug, splitLesson(r.body).tasks.length]));
  const { results: solved } = await env.DB.prepare("SELECT lesson, n FROM academy_solved WHERE user_id = ?1").bind(uid).all();
  const done = solved.filter((x) => x.n < (totals.get(x.lesson) || 0)).length;
  return { done, total: [...totals.values()].reduce((a, b) => a + b, 0) };
}

// на каком уходе со страницы попытка закрывается (первый — только предупреждение)
export const LEAVES = 2;

// отчёт без управляющих символов и лишней длины
export const cleanReport = (s) => String(s ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, REPORT_MAX);

// Закрывает попытку и фиксирует балл. На проверку уходит только набравший проходной балл, с отчётом и без блокировки.
// Один запрос с условием score IS NULL: два одновременных закрытия не отправят отчёт дважды.
export async function finalize(env, attempt, origin) {
  const solved = "(SELECT COALESCE(SUM(value), 0) FROM exam_answers WHERE attempt_id = ?1)";
  const row = await env.DB.prepare(
    `UPDATE exam_attempts SET score = ${solved}, ends_at = MIN(ends_at, ?2),
       review = CASE WHEN ${solved} >= ?3 AND length(report) >= ?4 AND leaves < ?5 THEN 'wait' END
     WHERE id = ?1 AND score IS NULL AND passed_at IS NULL RETURNING *`
  ).bind(attempt.id, now(), PASS, REPORT_MIN, LEAVES).first();
  if (row?.review === "wait") await sendReport(env, row, origin);
  return row;
}

export async function examState(env, a, track, origin) {
  const t = now();
  const { results: attempts } = await env.DB.prepare("SELECT * FROM exam_attempts WHERE user_id = ?1 AND track = ?2 ORDER BY id").bind(a.uid, track).all();
  const cert = await env.DB.prepare("SELECT * FROM certificates WHERE user_id = ?1 AND track = ?2 AND expires_at > ?3 ORDER BY issued_at DESC LIMIT 1").bind(a.uid, track, t).first();
  const last = attempts[attempts.length - 1] || null;
  const active = last && last.ends_at > t ? last : null;
  // время вышло, а «Завершить» не нажимали
  if (last && !active && last.score === null && !last.passed_at) Object.assign(last, await finalize(env, last, origin));
  const pending = !cert && last?.review === "wait" ? last : null;
  // сданная попытка, по которой ещё не выписан сертификат
  const used = last && (await env.DB.prepare("SELECT 1 AS ok FROM certificates WHERE attempt_id = ?1").bind(last.id).first());
  const passed = !cert && last?.passed_at && !used ? last : null;
  const waitUntil = !a.admin && last && !active && attempts.length % 2 === 0 ? last.ends_at + WAIT_DAYS * 86400 : 0;
  const blocked = !active && !passed && !cert && last?.leaves >= LEAVES;
  return { cert, active, passed, pending, blocked, last, attempts: attempts.length, waitUntil: waitUntil > t ? waitUntil : 0 };
}

export async function answers(env, attemptId) {
  const { results } = await env.DB.prepare("SELECT n, tries, solved_at, value FROM exam_answers WHERE attempt_id = ?1").bind(attemptId).all();
  return new Map(results.map((r) => [r.n, r]));
}

// ---------- сертификат ----------
export const cleanName = (s) => {
  const v = String(s ?? "").trim().replace(/\s+/g, " ").replace(/[‘’ʻʼ`]/g, "'");
  return /^\p{L}[\p{L}' -]{0,38}\p{L}$/u.test(v) ? v : null;
};

// вид DH3286194-DS: по номеру нельзя понять направление или сколько сертификатов выдано
export function certId() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // без I и O, похожих на 1 и 0
  const r = crypto.getRandomValues(new Uint32Array(11));
  const letter = (i) => abc[r[i] % abc.length];
  return `${letter(0)}${letter(1)}${Array.from(r.slice(2, 9), (v) => v % 10).join("")}-${letter(9)}${letter(10)}`;
}

export function expiry(issued) {
  const d = new Date(issued * 1000);
  d.setUTCFullYear(d.getUTCFullYear() + YEARS);
  return Math.floor(d.getTime() / 1000);
}
