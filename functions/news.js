// /news — советы по безопасности.
import { get, newsPage } from "./_lib/pages.js";

export const onRequest = get(newsPage);
