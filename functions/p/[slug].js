// /p/<slug> — страницы-разделы, созданные в админ-панели.
import { customPage, get } from "../_lib/pages.js";

export const onRequest = get(customPage);
