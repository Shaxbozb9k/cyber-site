// POST /api/lab { slug, lang, cmd, cwd } — одна команда учебного терминала урока.
import { allow, checkPost, clientIp, fail, json, readJson } from "../_lib/core.js";
import { access, isPaid, splitLesson } from "../_lib/academy.js";
import { runLine } from "../_lib/labshell.js";
import { runWin } from "../_lib/labwin.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  const a = await access(env, request);
  if (!a.visible || !a.reader) return fail("forbidden", 403);
  if (!(await allow(env, `lab:ip:${clientIp(request)}`, 300, 600))) return fail("rate", 429, { "Retry-After": "600" });
  const b = await readJson(request, 1000);
  if (!b || typeof b.slug !== "string" || typeof b.lang !== "string" || typeof b.cmd !== "string" || b.cmd.length > 300 || typeof b.cwd !== "string") return fail("bad_request");
  const row = await env.DB.prepare("SELECT body FROM lessons WHERE slug = ?1 AND lang = ?2 AND published = 1").bind(b.slug, b.lang).first();
  if (isPaid(b.slug) && !a.paid) return fail("forbidden", 403);
  const lab = row && splitLesson(row.body).lab;
  if (!lab) return fail("not_found", 404);
  return json({ ...(lab.os === "windows" ? runWin : runLine)(lab, b.cwd, b.cmd, b.lang), ok: true });
}
