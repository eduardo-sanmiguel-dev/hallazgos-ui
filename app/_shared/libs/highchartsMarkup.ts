// Las gráficas insertan nombres que captura un usuario (zonas, áreas,
// responsables, plantas) en títulos y tooltips con formato HTML. El
// sanitizador de Highcharts (AST) ya quita scripts y eventos, pero dejaba
// enlaces e imágenes hacia cualquier sitio: un nombre como
// `<a href="https://...">` se veía como liga en el dashboard de otros. Ninguna
// gráfica usa enlaces ni imágenes externas, así que solo se permiten
// referencias internas ("#", p. ej. degradados y clip-path del SVG).

export const CHART_ALLOWED_REFERENCES = ["#"];

interface AstLike {
  allowedReferences: string[];
}

export const restrictChartMarkup = (ast: AstLike) => {
  ast.allowedReferences = [...CHART_ALLOWED_REFERENCES];
};
