// Страница приложения CyberZen. Версия, размер и отпечаток берутся из dist/android/version.json,
// который пишет release.py при выпуске, поэтому после новой версии страницу править не нужно.
import { qrSvg } from "./exampage.js";
import { langOf } from "./lang.js";
import { esc, htmlResponse, layout } from "./render.js";

const FILE = /^\/android\/cyberzen-[0-9.]{1,12}\.apk$/;
const L = (ru, uz, en) => ({ ru, uz, en });

const T = {
  title: L("CyberZen для Android", "Android uçun CyberZen", "CyberZen for Android"),
  lead: L("Уроки Академии без интернета, проверка защиты телефона, инструменты и соревнования с друзьями.", "Akademiya darslari internetsiz, telefon himoyasini tekşiriş, vositalar va döstlar bilan bellaşuv.", "Academy lessons offline, a phone security check, tools and duels with friends."),
  download: L("Скачать APK", "APK yuklab oliş", "Download APK"),
  meta: L("Версия {v}, {s} МБ, Android 8 и новее", "{v} versiya, {s} MB, Android 8 va yangiroq", "Version {v}, {s} MB, Android 8 or newer"),
  none: L("Файл временно недоступен. Загляните позже.", "Fayl vaqtinça mavjud emas. Keyinroq kiring.", "The file is temporarily unavailable. Please come back later."),
  qr: L("Открыли на компьютере? Наведите камеру телефона на код.", "Kompyuterdan oçdingizmi? Telefon kamerasini kodga qarating.", "On a computer? Point your phone camera at the code."),
  features: L("Что внутри", "Ilovada nima bor", "What is inside"),
  steps: L("Как установить", "Qanday örnatiladi", "How to install"),
  safe: L("Безопасность", "Xavfsizlik", "Safety"),
  sum: L("Отпечаток файла (SHA-256)", "Fayl izi (SHA-256)", "File checksum (SHA-256)"),
  home: L("CyberZen на телефоне", "CyberZen telefoningizda", "CyberZen on your phone"),
  more: L("Подробнее →", "Batafsil →", "Learn more →"),
};
const FEATURES = [
  L(["Уроки без интернета", "Скачиваются на телефон, прогресс общий с сайтом."], ["Darslar internetsiz", "Telefonga yuklanadi, natija sayt bilan umumiy."], ["Lessons offline", "Saved on your phone, progress is shared with the site."]),
  L(["Друзья и вызовы", "Найдите друга по нику: кто решит больше заданий за 3 или 7 дней?"], ["Döstlar va bellaşuvlar", "Döstni nik orqali toping: 3 yoki 7 kunda kim köproq topşiriq yeçadi?"], ["Friends and duels", "Find a friend by nickname: who solves more tasks in 3 or 7 days?"]),
  L(["Проверка защиты", "Подскажет, что настроить на телефоне и в аккаунтах."], ["Himoya tekşiruvi", "Telefon va akkauntlarda nimani sozlaşni aytadi."], ["Security check", "Shows what to set up on your phone and accounts."]),
  L(["PIN и отпечаток", "Приложение можно закрыть от чужих глаз."], ["PIN va barmoq izi", "Ilovani begona közlardan yopiş mumkin."], ["PIN and fingerprint", "Keep the app closed to other people."]),
];
const STEPS = [
  L("Нажмите «Скачать APK» на телефоне и откройте скачанный файл.", "Telefonda “APK yuklab oliş” tugmasini bosing va yuklangan faylni oçing.", "Tap “Download APK” on your phone and open the downloaded file."),
  L("Android спросит разрешение на установку из браузера. Разрешите, после установки его можно выключить.", "Android brauzerdan örnatişga ruxsat söraydi. Ruxsat bering, örnatgandan keyin uni öçirib qöyiş mumkin.", "Android will ask to allow installs from the browser. Allow it; you can turn this off afterwards."),
  L("Войдите в аккаунт cyberzen.uz или создайте его в приложении.", "cyberzen.uz akkauntingizga kiring yoki uni ilovada yarating.", "Sign in with your cyberzen.uz account or create one in the app."),
];
const SAFE = [
  L("Приложения нет в Google Play. Скачивайте его только с cyberzen.uz: файлы из чатов и других сайтов могут быть подделкой.", "Ilova Google Play’da yöq. Uni faqat cyberzen.uz dan yuklab oling: çatlar va boşqa saytlardagi fayllar soxta bölişi mumkin.", "The app is not on Google Play. Download it only from cyberzen.uz: files from chats and other sites may be fake."),
  L("О новых версиях приложение сообщает само и обновляется внутри.", "Yangi versiya haqida ilovaning özi xabar beradi va içida yangilanadi.", "The app tells you about new versions and updates itself from inside."),
  L("Стоит версия старше 0.8? Один раз удалите её и установите заново. Аккаунт и прогресс на сайте сохранятся, PIN и личные записи на телефоне сотрутся.", "0.8 dan eski versiya turibdimi? Uni bir marta öçirib, qaytadan örnating. Akkaunt va saytdagi natija saqlanadi, PIN va telefondagi şaxsiy yozuvlar öçadi.", "Have a version older than 0.8? Uninstall it once and install again. Your account and progress on the site stay; the PIN and personal notes on the phone are erased."),
];
const SHOTS = [["home", L("Главный экран", "Asosiy ekran", "Home screen")], ["rating", L("Рейтинг и серия дней", "Reyting va kunlar seriyasi", "Rating and streak")], ["friends", L("Друзья и вызовы", "Döstlar va bellaşuvlar", "Friends and duels")]];

// Последняя версия или null, если файла нет или он испорчен.
export async function latestApp(env, request) {
  try {
    const r = await env.ASSETS.fetch(new URL("/android/version.json", request.url));
    const v = await r.json();
    return r.ok && FILE.test(v.file) && /^[0-9a-f]{64}$/.test(v.sha256) && Number.isSafeInteger(v.size) && /^[0-9.]{1,12}$/.test(v.versionName) ? v : null;
  } catch { return null; }
}

// Полоса на главной сайта: ведёт на страницу приложения.
export function appStrip(lang) {
  return `    <section class="section app-strip" data-noi18n>
      <div class="wrap">
        <div class="cy-panel"><div><h2 class="slash">${esc(T.home[lang])}</h2><p class="cat-desc">${esc(T.lead[lang])}</p></div><a class="btn primary" href="/android">${esc(T.more[lang])}</a></div>
      </div>
    </section>`;
}

export async function androidPage({ request, env }) {
  const lang = langOf(request);
  const t = (k) => esc(T[k][lang]);
  const v = await latestApp(env, request);
  const get = v
    ? `<p><a class="btn primary" href="${esc(v.file)}" download>${t("download")} ↓</a></p>
          <p class="app-meta">${t("meta").replace("{v}", esc(v.versionName)).replace("{s}", (v.size / 1e6).toFixed(1))}</p>`
    : `<p class="app-meta">${t("none")}</p>`;
  const list = (items) => items.map((x) => `            <li>${esc(x[lang])}</li>`).join("\n");
  const body = `    <section class="page-head" data-noi18n>
      <div class="wrap app-head">
        <div>
          <h1>${t("title")}</h1>
          <p>${t("lead")}</p>
          ${get}
        </div>
        <div class="app-qr">${qrSvg("https://cyberzen.uz/android")}<p>${t("qr")}</p></div>
      </div>
    </section>

    <section class="section" data-noi18n>
      <div class="wrap app-shots">
${SHOTS.map(([id, alt]) => `        <img src="/assets/img/app/${id}-${lang}.webp" width="412" height="916" loading="lazy" alt="${esc(alt[lang])}">`).join("\n")}
      </div>
    </section>

    <section class="section" data-noi18n>
      <div class="wrap">
        <h2 class="slash">${t("features")}</h2>
        <div class="h-cards app-cards">
${FEATURES.map((f) => `          <div class="h-card"><span class="h-card-t">${esc(f[lang][0])}</span><span class="h-card-d">${esc(f[lang][1])}</span></div>`).join("\n")}
        </div>
      </div>
    </section>

    <section class="section" data-noi18n>
      <div class="wrap app-cols">
        <div class="cy-panel">
          <h2 class="slash">${t("steps")}</h2>
          <ol>
${list(STEPS)}
          </ol>
        </div>
        <div class="cy-panel">
          <h2 class="slash">${t("safe")}</h2>
          <ul>
${list(SAFE)}
          </ul>${v ? `\n          <p class="app-sum"><span>${t("sum")}</span><code>${v.sha256}</code></p>` : ""}
        </div>
      </div>
    </section>`;
  return htmlResponse(layout(request, env, { title: `${T.title[lang]} — CyberZen`, desc: T.lead[lang], body, canonical: "/android" }), 200, request);
}
