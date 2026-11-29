import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * EN9: o negócio é um estúdio (Pilates, dança, depilação), não uma clínica. Nenhum texto
 * visível pode dizer "clínica"/"clínico" (com acento, em qualquer caixa), nem no prontuário.
 * Identificadores (`clinicId`, `clinical`, `CLINIC_NOT_FOUND`, chaves `{{clinica_nome}}`) não
 * têm acento e ficam como estão.
 *
 * Heurística: varre o código de produção (web, API e contratos; fora de testes e
 * `test-support`) depois de apagar os comentários com um leitor simples que conhece strings
 * ('…', "…", `…`), comentários de linha (`//`) e de bloco (`/* … *\/`, inclusive `{/* … *\/}`
 * do JSX) e, no HTML, `<!-- … -->`. Texto JSX e literais continuam na varredura. Uma aspa
 * solta em texto JSX pode fazer um comentário seguinte ser lido como string: o erro vai para
 * o lado seguro (aponta a mais, nunca esconde).
 *
 * Fora da varredura: o Manual MCP (`modules/manual`), gerado a partir dos guias de `docs/`,
 * que têm revisão própria.
 */
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const scannedRoots = [
  "apps/web/src",
  "apps/web/index.html",
  "apps/api/src",
  "packages/contracts/src",
];
const clinicWord = /cl[íÍ]nic/iu;
const sourceFile = /\.(ts|tsx|mts|cts|js|mjs|cjs|html|css|json)$/;
const ignored =
  /(\.test\.|[\\/]test-support[\\/]|test-setup\.|[\\/]modules[\\/]manual[\\/])/;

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

/** Troca os comentários por espaços, preservando as quebras de linha (e a numeração). */
function stripComments(source: string, html = false): string {
  if (html)
    return source.replace(/<!--[\s\S]*?-->/g, (comment) =>
      comment.replace(/[^\n]/g, " "),
    );
  let output = "";
  let quote: string | null = null;
  let index = 0;
  while (index < source.length) {
    const char = source[index] as string;
    const next = source[index + 1];
    if (quote) {
      output += char;
      if (char === "\\") {
        output += next ?? "";
        index += 2;
        continue;
      }
      if (char === quote || (char === "\n" && quote !== "`")) quote = null;
      index += 1;
      continue;
    }
    if (char === "/" && next === "/") {
      const end = source.indexOf("\n", index);
      const stop = end === -1 ? source.length : end;
      output += " ".repeat(stop - index);
      index = stop;
      continue;
    }
    if (char === "/" && next === "*") {
      const end = source.indexOf("*/", index + 2);
      const stop = end === -1 ? source.length : end + 2;
      output += source.slice(index, stop).replace(/[^\n]/g, " ");
      index = stop;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") quote = char;
    output += char;
    index += 1;
  }
  return output;
}

describe("textos visíveis falam em estúdio", () => {
  it("o leitor apaga comentários e mantém strings e texto JSX", () => {
    const sample = [
      "// Fuso da clínica",
      "/** Dados da clínica",
      " * do cadastro. */",
      'const url = "https://x//clínica";',
      "<p>{/* clínica */}Equipe da clínica</p>",
    ].join("\n");
    const lines = stripComments(sample).split("\n");
    expect(lines).toHaveLength(5);
    expect(clinicWord.test(lines[0] ?? "")).toBe(false);
    expect(clinicWord.test(lines[1] ?? "")).toBe(false);
    expect(clinicWord.test(lines[2] ?? "")).toBe(false);
    expect(clinicWord.test(lines[3] ?? "")).toBe(true);
    expect(lines[4]).toContain("Equipe da clínica");
    expect(lines[4]).not.toContain("{/*");
    expect(clinicWord.test("CLÍNICO")).toBe(true);
    expect(clinicWord.test("clinicId clinical clinica_nome")).toBe(false);
  });

  it('não deixa "clínica"/"clínico" no código de produção', async () => {
    const files = (await Promise.all(scannedRoots.map(productionFiles))).flat();
    expect(files.length).toBeGreaterThan(100);
    const leftovers: string[] = [];
    for (const file of files) {
      const source = await readFile(file, "utf8");
      const lines = stripComments(source, file.endsWith(".html")).split("\n");
      lines.forEach((line, index) => {
        if (clinicWord.test(line))
          leftovers.push(
            `${file.slice(repoRoot.length)}:${index + 1}: ${line.trim()}`,
          );
      });
    }
    expect(leftovers).toEqual([]);
  });
});
