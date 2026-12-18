// Главная: строка «Запустить» открывает CYPHERN с введённым текстом. На сервер ничего не уходит.
(() => {
  const form = document.getElementById("quick-form");
  const input = document.getElementById("quick-in");
  if (!form || !input) return;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    // текст передаётся через память вкладки: в адрес он не попадает
    try { if (input.value) sessionStorage.setItem("cz-text", input.value); } catch (_) { /* память вкладки закрыта: откроется пустой инструмент */ }
    location.href = "/decode#enc";
  });
})();
