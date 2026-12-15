// ВРЕМЕННО: парящие сердечки на главной. Подключается только из functions/_lib/pages.js (список scripts главной).
// Чтобы убрать: удалить этот файл, блок «сердечки» в assets/css/main.css и "hearts.js" из scripts главной (или git revert коммита).
// Не мешает странице: слой не принимает касания, не больше 14 сердечек сразу, пауза в фоновой вкладке,
// при включённой в системе настройке «уменьшить анимацию» не запускается.
(() => {
  "use strict";
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const layer = document.createElement("div");
  layer.className = "hearts";
  layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);

  const MAX = 14;
  function spawn() {
    if (document.hidden || layer.childElementCount >= MAX) return;
    const el = document.createElement("span");
    el.className = "heart s" + (1 + Math.floor(Math.random() * 3));
    el.textContent = "❤️";
    el.style.setProperty("--x", (Math.random() * 96).toFixed(1) + "%");
    el.style.setProperty("--dx", (Math.random() * 120 - 60).toFixed(0) + "px");
    el.style.setProperty("--dur", (7 + Math.random() * 6).toFixed(1) + "s");
    el.addEventListener("animationend", () => el.remove());
    layer.append(el);
  }
  for (let i = 0; i < 5; i++) setTimeout(spawn, i * 350);
  setInterval(spawn, 800);
})();
