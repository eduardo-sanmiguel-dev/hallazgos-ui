import { describe, expect, test } from "vite-plus/test";

import { rollingChars } from "../../app/_shared/utils/rollingDigits";

describe("rollingChars", () => {
  test("separa dígitos y símbolos de un valor ya formateado", () => {
    expect(rollingChars("$1,234")).toEqual([
      { key: "s5$", char: "$" },
      { key: "d4", digit: 1 },
      { key: "s3,", char: "," },
      { key: "d2", digit: 2 },
      { key: "d1", digit: 3 },
      { key: "d0", digit: 4 },
    ]);
    expect(rollingChars("25.0%").map((c) => ("digit" in c ? c.digit : c.char))).toEqual([
      2,
      5,
      ".",
      0,
      "%",
    ]);
  });

  test("las llaves cuentan desde la derecha: 99 → 100 conserva unidades y decenas", () => {
    const before = rollingChars("99").map((c) => c.key);
    const after = rollingChars("100").map((c) => c.key);
    expect(after.slice(1)).toEqual(before);
    expect(after[0]).toBe("d2");
  });

  test("un símbolo no comparte llave con un dígito en la misma posición", () => {
    expect(rollingChars("—")[0].key).not.toBe(rollingChars("5")[0].key);
    expect(rollingChars("")).toEqual([]);
  });
});
