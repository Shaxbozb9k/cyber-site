// /obuna — тарифы и оплата подписки.
import { subPage } from "./_lib/academy.js";
import { get } from "./_lib/pages.js";

export const onRequest = get(({ env, request }) => subPage(env, request));
