// Кнопка тарифа: просим у сайта счёт и открываем его в Telegram.
(() => {
  const box = document.querySelector(".ac-plans");
  if (!box) return;
  const note = box.querySelector(".ac-pay-note");
  box.addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-plan]");
    if (!b) return;
    b.disabled = true;
    try {
      const r = await fetch("/api/pay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: b.dataset.plan }) });
      const d = await r.json();
      if (!d.ok || !/^https:\/\/t\.me\//.test(d.url)) throw new Error();
      location.href = d.url;
    } catch (_) {
      note.textContent = note.dataset.error;
    }
    b.disabled = false;
  });
})();
