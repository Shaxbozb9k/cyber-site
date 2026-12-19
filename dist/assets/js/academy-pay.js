// Страница подписки: счёт в Telegram Stars и заявка об оплате переводом на карту.
(() => {
  const box = document.querySelector(".ac-plans");
  const post = async (url, data) => (await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) })).json();
  if (box) {
    const note = box.querySelector(".ac-pay-note");
    box.addEventListener("click", async (e) => {
      const b = e.target.closest("button[data-plan]");
      if (!b) return;
      b.disabled = true;
      try {
        const d = await post("/api/pay", { plan: b.dataset.plan });
        if (!d.ok || !/^https:\/\/t\.me\//.test(d.url)) throw new Error();
        location.href = d.url;
      } catch (_) {
        note.textContent = note.dataset.error;
      }
      b.disabled = false;
    });
  }

  // выбор валюты запоминается в cookie: страница сразу приходит с ценами в ней
  document.querySelector(".ac-cur")?.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-cur]");
    if (!b) return;
    document.cookie = `cz_cur=${b.dataset.cur}; path=/; max-age=31536000; SameSite=Lax`;
    location.reload();
  });

  const form = document.querySelector(".ac-card-pay");
  if (!form) return;
  const { plan, method } = form.elements;
  const status = form.querySelector(".ac-card-status");
  // номер карты и сумма зависят от выбранных тарифа и карты
  const show = () => {
    form.querySelectorAll("[data-card]").forEach((x) => { x.hidden = x.dataset.card !== method.value; });
    form.querySelector(".ac-sum").textContent = plan.selectedOptions[0].dataset[method.value];
  };
  form.addEventListener("change", show);
  // кнопка «Оплатить картой» на тарифе выбирает его в форме
  document.querySelectorAll("a[data-card-plan]").forEach((a) => a.addEventListener("click", () => {
    plan.value = a.dataset.cardPlan;
    show();
  }));
  show();
  const receipt = form.querySelector(".ac-receipt");
  form.querySelector(".ac-paid").addEventListener("click", (e) => {
    e.target.hidden = true;
    receipt.hidden = false;
  });
  // любое фото уменьшается и сжимается в JPEG прямо в браузере
  const shrink = async (file) => {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * k);
    canvas.height = Math.round(img.height * k);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.8);
  };
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const b = receipt.querySelector("button");
    const file = form.elements.receipt.files[0];
    if (!file) return;
    b.disabled = true;
    try {
      const d = await post("/api/card", { plan: plan.value, method: method.value, receipt: await shrink(file) });
      if (!d.ok) throw new Error();
      status.textContent = status.dataset.sent;
      return;
    } catch (_) {
      status.textContent = status.dataset.error;
    }
    b.disabled = false;
  });
})();
