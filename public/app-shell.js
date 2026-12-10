// Esqueleto de la carga inicial (index.html): antes de pintar, elige el tema
// que guardó la persona (o el del sistema) y si la ruta es pública (sin menú)
// o un formulario (sin barra inferior). Archivo aparte: la CSP no permite
// scripts en línea. Sin JavaScript, el CSS usa el tema del sistema.
(function () {
  var html = document.documentElement;
  var mode = null;
  try {
    mode = localStorage.getItem("colorMode");
  } catch {
    mode = null;
  }
  if (mode !== "light" && mode !== "dark") {
    mode = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  html.setAttribute("data-shell-theme", mode);
  var path = location.pathname;
  var kind = /^\/(privacy|terms|unsubscribe)?\/?$/.test(path)
    ? "public"
    : /\/form(\/|$)/.test(path)
      ? "form"
      : "app";
  html.setAttribute("data-shell", kind);
})();
