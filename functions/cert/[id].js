// /cert/<номер> — открытая страница проверки сертификата.
import { certPage } from "../_lib/exampage.js";
import { get } from "../_lib/pages.js";

export const onRequest = get(({ env, request, params }) => certPage(env, request, String(params.id || "")));
