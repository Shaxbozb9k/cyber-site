// /academy — карта курса (на академическом поддомене это главная страница).
import { mapPage } from "../_lib/academy.js";
import { get } from "../_lib/pages.js";

export const onRequest = get(({ env, request }) => mapPage(env, request));
