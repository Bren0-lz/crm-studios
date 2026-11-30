// Material permitido explicitamente; nunca percorre o repositório nem copia testes para respostas.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { checkManual, staleWarning } from "./mcp-manual-freshness.mjs";
const root = fileURLToPath(new URL("../", import.meta.url));
const file = join(root, "apps/api/src/modules/manual/manual-data.json");
const manualPath = "docs/manual-crm-organiza-studios.md";
const sha = (text) => createHash("sha256").update(text).digest("hex");
const slug = (text) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const read = (path) => readFileSync(join(root, path), "utf8");
const git = (...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
if (process.argv.includes("--write")) {
  const manual = read(manualPath);
  const originalRevision = manual.match(/\[`([a-f0-9]{40})`\]/)?.[1];
  if (!originalRevision) throw new Error("Manual sem revisão auditada");
  const revision = git("rev-parse", "HEAD");
  const sourceHashes = {};
  const excluded = [];
  const chapters = [];
  const tutorials = manual
    .split("## Tutoriais\n")[1]
    ?.split("## Pendências de verificação")[0];
  if (!tutorials) throw new Error("Tutoriais não encontrados");
  for (const block of tutorials.split(/^## /m).slice(1)) {
    const title = block.split("\n")[0].trim();
    const sources = [
      ...block.matchAll(
        /https:\/\/github\.com\/Bren0-lz\/crm-studios\/blob\/([a-f0-9]{40})\/([^\s)#]+)/g,
      ),
    ];
    if (
      !sources.length ||
      sources.some(
        ([, sourceRevision, path]) =>
          read(path) !==
          execFileSync("git", ["show", `${sourceRevision}:${path}`], {
            cwd: root,
            encoding: "utf8",
          }),
      )
    ) {
      excluded.push(title);
      continue;
    }
    const paths = [...new Set(sources.map(([, , path]) => path))];
    for (const path of paths) sourceHashes[path] = sha(read(path));
    const text = `## ${block}`
      .replaceAll(originalRevision, revision)
      .replace(/<a id="[^"]+"><\/a>\s*/g, "")
      .trim();
    const references = [
      ...text.matchAll(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g),
    ].map((m) => ({ titulo: m[1], url: m[2] }));
    chapters.push({
      // Id derivado do título: não muda quando outro tutorial é excluído na regeneração.
      id: slug(title),
      titulo: title,
      trecho: text.split("**Fontes:**")[0].trim(),
      referencias: references,
      fontes: paths,
    });
  }
  const curatedPath = "docs/ajuda-mcp-clientes.md";
  const curated = read(curatedPath);
  const reviewedRevision = curated.match(/`([a-f0-9]{40})`/)?.[1];
  if (!reviewedRevision) throw new Error("Ajuda de clientes sem revisão");
  const curatedPaths = [
    ...new Set(
      [
        ...curated.matchAll(
          new RegExp(`/blob/${reviewedRevision}/([^\\s)]+)`, "g"),
        ),
      ].map((m) => m[1]),
    ),
  ];
  if (
    !curatedPaths.length ||
    curatedPaths.some(
      (path) =>
        read(path) !==
        execFileSync("git", ["show", `${reviewedRevision}:${path}`], {
          cwd: root,
          encoding: "utf8",
        }),
    )
  )
    throw new Error(
      "Revise a ajuda de clientes contra o código deste deploy e atualize sua revisão.",
    );
  for (const path of curatedPaths) sourceHashes[path] = sha(read(path));
  const references = [
    ...curated.matchAll(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g),
  ].map((m) => ({ titulo: m[1], url: m[2] }));
  chapters.unshift({
    id: "cadastrar-cliente",
    titulo: curated.split("\n")[0].replace(/^# /, ""),
    trecho: curated
      .split("**Fontes:**")[0]
      .replace(/^# .*\n\nRevisão[^\n]+\n/, "")
      .trim(),
    referencias: references,
    fontes: curatedPaths,
  });
  sourceHashes[curatedPath] = sha(curated);
  const fieldGuidesPath = "docs/guias-mcp-fluxos-verificados.md";
  const fieldGuides = read(fieldGuidesPath);
  const fieldRevision = fieldGuides.match(
    /^Revisão das fontes: `([a-f0-9]{40})`/m,
  )?.[1];
  if (!fieldRevision)
    throw new Error("Guias verificados sem revisão das fontes");

  const fieldHeadings = /^## ([A-Z]{2}\d{2}) · (.+)$/gm;
  const entries = [...fieldGuides.matchAll(fieldHeadings)];
  if (!entries.length) throw new Error("Nenhum guia verificado encontrado");

  const fieldIds = new Set();
  for (const [index, entry] of entries.entries()) {
    const [heading, id, title] = entry;
    const body = fieldGuides.slice(
      entry.index + heading.length,
      entries[index + 1]?.index,
    );
    const [lesson, metadata] = body.split(/^\*\*Perguntas:\*\* /m);
    const [questionLine, sources] =
      metadata?.split(/^\*\*Fontes:\*\*\s*/m) ?? [];
    const questions = questionLine?.trim().split(" | ").filter(Boolean) ?? [];
    const references = [
      ...(sources ?? "").matchAll(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g),
    ].map(([, titulo, url]) => ({ titulo, url }));
    if (
      fieldIds.has(id) ||
      !lesson.trim() ||
      !questions.length ||
      !references.length
    ) {
      throw new Error(`Guia verificado incompleto ou duplicado: ${id}`);
    }
    fieldIds.add(id);
    const paths = new Set();
    // Um guia pode citar uma fonte revista depois da revisão geral do manual.
    const sourcePrefix = "https://github.com/Bren0-lz/crm-studios/blob/";
    for (const { url } of references) {
      const pinned = url
        .slice(sourcePrefix.length)
        .match(/^([a-f0-9]{40})\/([^#]+)/);
      if (!url.startsWith(sourcePrefix) || !pinned)
        throw new Error(`Fonte sem revisão fixa: ${id}`);
      const [, sourceRevision, path] = pinned;
      const contents = read(path);
      const reviewedContents = execFileSync(
        "git",
        ["show", `${sourceRevision}:${path}`],
        {
          cwd: root,
          encoding: "utf8",
        },
      );
      if (contents !== reviewedContents) {
        throw new Error(`Revise o guia ${id}: a fonte ${path} mudou.`);
      }
      sourceHashes[path] = sha(contents);
      paths.add(path);
    }
    chapters.push({
      id,
      titulo: title,
      trecho: `## ${title}\n\n${lesson.trim()}`,
      referencias: references,
      perguntas: questions,
      fontes: [...paths],
    });
  }
  sourceHashes[fieldGuidesPath] = sha(fieldGuides);
  if (!chapters.length)
    throw new Error("Nenhum tutorial com fontes iguais à revisão auditada");
  const material = sha(JSON.stringify(chapters));
  writeFileSync(
    file,
    `${JSON.stringify({ revisao: revision, material, manualPath, manualSha256: sha(manual), sourceHashes, excluidos: excluded, capitulos: chapters }, null, 2)}\n`,
  );
  console.log(
    `Manual MCP revisado: ${chapters.length} tutoriais; ${excluded.length} excluídos por alteração das fontes.`,
  );
} else {
  // Uma fonte citada que mudou num PR do CRM não pode travar o build de todos: o guia
  // afetado só sai do pacote publicado (hostinger-build) até alguém revisá-lo.
  // --strict falha nesse caso, para quem quer garantir o catálogo completo.
  const data = JSON.parse(readFileSync(file, "utf8"));
  const check = checkManual(data, (path) =>
    existsSync(join(root, path)) ? read(path) : undefined,
  );
  if (check.stale.length) {
    const message = staleWarning(check);
    if (process.argv.includes("--strict")) throw new Error(message);
    console.warn(
      process.env.GITHUB_ACTIONS
        ? `::warning title=Manual MCP::${message.replaceAll("\n", " ")}`
        : `⚠ ${message}`,
    );
  }
  console.log(
    `Manual MCP: ${check.fresh.capitulos.length} de ${data.capitulos.length} guias conferem com este build, revisão ${data.revisao}.`,
  );
}
