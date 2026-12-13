// Главная страница: собирается из базы (последние статьи).
import { get, homePage } from "./_lib/pages.js";

export const onRequest = get(homePage);
