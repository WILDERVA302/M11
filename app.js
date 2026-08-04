/* =========================================================
   Asistente Oficial M11 — punto de entrada
   -----------------------------------------------------------
   Antes de este archivo se cargan (ver index.html), en orden:
   js/m11-engine.js, js/calendar.js, js/state.js, js/audit.js,
   js/libro.js, js/libro-ui.js, js/evaluacion.js,
   js/evaluacion-ui.js, js/countdown.js, js/ui.js, js/onboarding.js,
   js/events.js. Todos comparten el namespace window.M11.
   (js/exportar.js y js/lamina.js quedaron retirados de producción —
   ver skills/ y experimental/laminas/ en la raíz del proyecto.)
   ========================================================= */
if (window.M11.OnboardingUI) window.M11.OnboardingUI.aplicarConfiguracionGuardada();
if (window.M11.Libro) window.M11.Libro.migrarDesdeHistorialAntiguo();
// Se pone al día con bloques de 20 ya completos en los datos existentes
// (por ejemplo, tras migrar un historial con muchos partidos previos).
if (window.M11.Evaluacion) window.M11.Evaluacion.verificarYRegistrar();
window.M11.Events.init();
if (window.M11.Calendario && window.M11.Calendario.cargarDesdeApiSiEsNecesario) {
  window.M11.Calendario.cargarDesdeApiSiEsNecesario().then(loaded => {
    if (loaded && window.M11.UI) window.M11.UI.render();
  });
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js').catch(() => {});
  });
}
