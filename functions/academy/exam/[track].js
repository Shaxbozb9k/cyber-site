// /academy/exam/<blue|red> — практический экзамен.
import { examPage } from "../../_lib/exampage.js";
import { get } from "../../_lib/pages.js";

export const onRequest = get(({ env, request, params }) => examPage(env, request, String(params.track || "")));
