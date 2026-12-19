// POST /api/weblab { slug, lang } — запустить веб-лабораторию урока. Ответ: { ok: true, url, minutes }.
import { allow, checkPost, fail, json, readJson } from "../_lib/core.js";
import { access, splitLesson } from "../_lib/academy.js";

const MINUTES = 60;
const hex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  const a = await access(env, request);
  if (!a.visible || !a.uid) return fail("forbidden", 403);
  const b = await readJson(request, 500);
  if (!b || typeof b.slug !== "string" || typeof b.lang !== "string") return fail("bad_request");
  if (a.locked(b.slug)) return fail("forbidden", 403);
  const row = await env.DB.prepare("SELECT body FROM lessons WHERE slug = ?1 AND lang = ?2 AND published = 1").bind(b.slug, b.lang).first();
  const kind = row && splitLesson(row.body).lab?.web;
  if (!kind) return fail("not_found", 404);
  if (!(await allow(env, `weblab:user:${a.uid}`, 20, 3600))) return fail("rate", 429, { "Retry-After": "3600" });
  const id = hex(), t = Math.floor(Date.now() / 1000);
  // активная лаборатория одна: прежние закрываются (строки остаются, чтобы найденный там флаг засчитался)
  await env.DB.prepare("UPDATE lab_instances SET expires_at = ?2 WHERE user_id = ?1 AND expires_at > ?2").bind(a.uid, t).run();
  await env.DB.prepare("INSERT INTO lab_instances (id, user_id, lab, flag, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
    .bind(id, a.uid, kind, `CZ{${hex()}}`, t, t + MINUTES * 60).run();
  return json({ ok: true, url: `https://${id}.${env.LAB_DOMAIN || "cyberzen.website"}/`, minutes: MINUTES });
}
