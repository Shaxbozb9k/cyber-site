// /academy/<код> — урок. Текст отдаётся только тому, кому он доступен.
import { lessonPage } from "../_lib/academy.js";
import { get } from "../_lib/pages.js";

export const onRequest = get(({ env, request, params }) => lessonPage(env, request, String(params.slug || "")));
