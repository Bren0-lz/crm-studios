import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PRODUCT_NAME } from "@crm/contracts";
import { describe, expect, it } from "vitest";

/**
 * O produto se chama "Organiza Studios" (`PRODUCT_NAME`); o nome do estúdio vem do cadastro
 * em Configurações. O nome antigo não pode sobrar no código de produção (web, API e
 * contratos). Testes e documentação ficam de fora.
 */
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const scannedRoots = [
  "apps/web/src",
  "apps/web/index.html",
  "apps/api/src",
  "packages/contracts/src",
];
const oldName = /studios\s+aryana/i;
const sourceFile = /\.(ts|tsx|mts|cts|js|mjs|cjs|html|css|json)$/;
const ignored = /(\.test\.|[\\/]test-support[\\/]|test-setup\.)/;

async function productionFiles(path: string): Promise<string[]> {
  const absolute = `${repoRoot}${path}`;
  if (sourceFile.test(path)) return [absolute];
  const entries = await readdir(absolute, {
    recursive: true,
    withFileTypes: true,
  });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`)
    .filter((file) => sourceFile.test(file) && !ignored.test(file));
}

describe("nome do produto", () => {
  it("é Organiza Studios", () => {
    expect(PRODUCT_NAME).toBe("Organiza Studios");
  });

  it("não deixa o nome antigo no código de produção", async () => {
    const files = (await Promise.all(scannedRoots.map(productionFiles))).flat();
    expect(files.length).toBeGreaterThan(100);
    const leftovers: string[] = [];
    for (const file of files) {
      const lines = (await readFile(file, "utf8")).split("\n");
      lines.forEach((line, index) => {
        if (oldName.test(line))
          leftovers.push(
            `${file.slice(repoRoot.length)}:${index + 1}: ${line.trim()}`,
          );
      });
    }
    expect(leftovers).toEqual([]);
  });

  it("usa a constante no título da aba", async () => {
    const html = await readFile(`${repoRoot}apps/web/index.html`, "utf8");
    expect(html).toContain("<title>%PRODUCT_NAME%</title>");
  });
});
