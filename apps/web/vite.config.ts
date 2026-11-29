import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { coverageFor, testProjects } from "../../scripts/testing.mts";
// Caminho relativo (e não `@crm/contracts`): a configuração é empacotada antes dos aliases.
import { PRODUCT_NAME } from "../../packages/contracts/src/common/product.ts";

export default defineConfig({
  plugins: [
    react(),
    // Título da aba com o nome do produto da constante compartilhada.
    {
      name: "product-name-title",
      transformIndexHtml: (html) =>
        html.replaceAll("%PRODUCT_NAME%", PRODUCT_NAME),
    },
  ],
  server: { port: 5173 },
  test: {
    projects: testProjects("jsdom"),
    coverage: coverageFor("web"),
    maxWorkers: 2,
    environment: "jsdom",
    setupFiles: "./src/test-setup.ts",
    // A máquina de desenvolvimento às vezes fica lenta (OneDrive, antivírus); 5s gerava falsos timeouts.
    testTimeout: 20_000,
  },
});
