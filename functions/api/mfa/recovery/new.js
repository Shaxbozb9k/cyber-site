// POST /api/mfa/recovery/new { password } — выпустить 8 новых резервных кодов (старые перестают работать).
// Нужны пройденный второй шаг и пароль. Коды показываются один раз.
import { audit, checkPost, fail, json, mfaConfigured, readJson, requireAdmin } from "../../../_lib/core.js";
import { newRecoveryStatements, passwordGate } from "../../../_lib/mfaadmin.js";

export async function onRequestPost({ request, env }) {
  const bad = checkPost(request);
  if (bad) return bad;
  if (!mfaConfigured(env)) return fail("mfa_unavailable", 503);
  const a = await requireAdmin(env, request);
  if (a.res) return a.res;
  const denied = await passwordGate(env, request, a.s, await readJson(request));
  if (denied) return denied;
  const { codes, stmts } = await newRecoveryStatements(env, a.s.user.id);
  await env.DB.batch(stmts);
  await audit(env, request, "mfa.recovery.new", a.s.user.email);
  return json({ ok: true, recovery: codes });
}
