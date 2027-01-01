// /android — страница мобильного приложения. Сами файлы (APK и version.json) лежат рядом, в dist/android/.
import { androidPage } from "./_lib/androidpage.js";
import { get } from "./_lib/pages.js";

export const onRequest = get(androidPage);
