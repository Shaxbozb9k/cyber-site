// /blog — список статей.
import { blogPage, get } from "../_lib/pages.js";

export const onRequest = get(blogPage);
