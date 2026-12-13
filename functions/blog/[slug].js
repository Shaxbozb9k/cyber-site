// /blog/<slug> — страница статьи.
import { get, postPage } from "../_lib/pages.js";

export const onRequest = get(postPage);
