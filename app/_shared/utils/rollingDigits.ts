/** Un carácter del valor de un indicador: dígito que gira o símbolo fijo. */
export type RollingChar = { key: string; digit: number } | { key: string; char: string };

/**
 * Parte un valor ya formateado ("$1,234", "25.0%") en caracteres. Las llaves
 * cuentan desde la derecha: al pasar de 99 a 100 las unidades y decenas
 * conservan su columna (y giran) y solo aparece la de centenas. La llave
 * incluye el tipo para que un símbolo no se reutilice como dígito.
 */
export function rollingChars(value: string): RollingChar[] {
  // Valores numéricos formateados: sin emojis ni caracteres compuestos.
  const chars = value.split("");
  return chars.map((char, index) => {
    const fromEnd = chars.length - 1 - index;
    return /\d/.test(char)
      ? { key: `d${fromEnd}`, digit: Number(char) }
      : { key: `s${fromEnd}${char}`, char };
  });
}
