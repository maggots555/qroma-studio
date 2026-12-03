import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  // Los cálculos puros viven en tests/unit y corren con node:test. Playwright no debe abrir Chromium para ellos.
  testIgnore: ["**/unit/**"],
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:4399",
    actionTimeout: 10000,
    viewport: { width: 1440, height: 920 },
    launchOptions: {
      executablePath:
        process.env.QROMA_CHROMIUM ??
        (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
    },
  },
  webServer: {
    // Compila en la raíz y se queda sirviendo dist/. astro preview se cierra solo y Playwright lo toma como fallo.
    command: "node scripts/preview-e2e.mjs",
    url: "http://127.0.0.1:4399",
    reuseExistingServer: false,
    timeout: 180000,
  },
});
