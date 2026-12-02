import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { DEV_LOGIN_KEYS, devLoginEnv } from "../../scripts/dev-login.mjs";

const env = {
  VITE_DEV_LOGIN_EMAIL: "dev@example.test",
  VITE_DEV_LOGIN_PASSWORD: "dev-password",
};

describe("prellenado del login en desarrollo", () => {
  it("toma los valores de .env.development solo en modo development", () => {
    expect(devLoginEnv("development", env)).toEqual(env);
  });

  it("deja las llaves vacías en development si no están definidas", () => {
    expect(devLoginEnv("development", {})).toEqual({
      VITE_DEV_LOGIN_EMAIL: "",
      VITE_DEV_LOGIN_PASSWORD: "",
    });
  });

  it.each(["production", "test", "staging"])(
    "nunca incrusta credenciales en un build %s",
    (mode) => {
      expect(Object.values(devLoginEnv(mode, env))).toEqual(DEV_LOGIN_KEYS.map(() => ""));
    },
  );

  it.each(["FormLogin.tsx", "FormForgotPassword.tsx", "FormRestorePassword.tsx"])(
    "%s no tiene correos ni contraseñas fijos",
    (file) => {
      const source = readFileSync(`app/_components/login/${file}`, "utf8");
      expect(source).not.toMatch(/["'`][^"'`\s]+@[^"'`\s]+\.[a-z]{2,}["'`]/i);
      expect(source).not.toContain("import.meta.env.MODE");
      expect(source).toContain("import.meta.env.VITE_DEV_LOGIN_EMAIL");
    },
  );
});
