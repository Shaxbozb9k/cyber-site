// POST /api/mfa/tg/enable { password? } — включить Telegram как способ второго шага.
// Бот присылает кнопки с числами, как при входе. Способ включается только когда верное число нажато в боте:
// так мы убеждаемся, что бот работает, ДО включения, и админ не запрёт себя.
// Первый способ (состояние "enroll") пароля не просит: способов ещё нет. Позже нужен вход с пройденным вторым шагом и пароль.
import { audit, checkPost, fail, json, mfaConfigured, now, readJson, requireAdmin } from "../../../_lib/core.js";
import { startChallenge } from "../../../_lib/tglogin.js";
import { passwordGate } from "../../../_lib/mfaadmin.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  const a = await requireAdmin(env, request, { needMfa: false });
  if (a.res) return a.res;
  const st = a.s.user.mfa;
  if (a.s.user.tg) return fail("already_enabled", 409);
  if (st === "required") return fail("mfa", 403); // сначала обычный второй шаг
  if (st !== "enroll" && st !== "ok") return fail("not_enabled", 409);
  // Резервные коды хешируются секретом TOTP_KEY: без него Telegram включать нельзя, иначе запасного входа не будет.
  if (!mfaConfigured(env)) return fail("mfa_unavailable", 503);
  if (st === "ok") {
    const denied = await passwordGate(env, request, a.s, await readJson(request));
    if (denied) return denied;
  }

  const r = await startChallenge(env, request, a.s);
  if (r.status === "locked") {
    await audit(env, request, "login.locked", a.s.user.email, "tg enable");
    return fail("locked", 423, { "Retry-After": String(Math.max(1, r.until - now())) });
  }
  if (r.status === "rate") return fail("rate", 429, { "Retry-After": "900" });
  if (r.status !== "ok") return fail("tg_unavailable", 503);
  // Запоминаем: именно этот запрос включает способ (проверяется ботом при нажатии верного числа).
  await env.DB.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES ('mfa_tg_intent', ?1, ?2)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).bind(r.id, now()).run();
  return json({ ok: true, code: r.code, left: r.left });
}
