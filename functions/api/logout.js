// POST /api/logout — удаляет сессию на сервере и стирает cookie. Нужен заголовок X-CSRF.
import { checkPost, fail, getSession, json, sessionCookie } from "../_lib/core.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  const s = await getSession(env, request);
  if (!s) return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(request, "", 0) });
  if (request.headers.get("X-CSRF") !== s.csrf) return fail("bad_csrf", 403);
  await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?1").bind(s.tokenHash).run();
  return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(request, "", 0) });
}
