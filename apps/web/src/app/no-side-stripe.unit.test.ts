import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * QV10: nenhuma faixa lateral colorida em nenhum lugar do sistema, inclusive a agenda
 * (pedido do dono, 19/10). Divisores neutros (cor de linha/cinza) continuam permitidos.
 */
const srcDir = `${process.cwd()}/src`;
const stylesDir = `${srcDir}/styles`;
const cssFiles = readdirSync(stylesDir)
  .filter((file) => file.endsWith(".css"))
  .map((file) => ({
    file,
    css: readFileSync(`${stylesDir}/${file}`, "utf8").replace(
      /\/\*[\s\S]*?\*\//g,
      "",
    ),
  }));

/** Cores neutras de divisor; qualquer outra cor numa borda/sombra lateral é faixa colorida. */
const neutralColors = [
  "var(--line)",
  "var(--muted)",
  "#ece9e2",
  "#dcd9d0",
  "transparent",
];

function isNeutral(value: string) {
  const normalized = value.trim().toLowerCase();
  if (/^(0|none|0px|initial|unset|inherit)$/.test(normalized)) return true;
  return neutralColors.some((color) => normalized.includes(color));
}

/** Pares seletor/declaração de cada regra (inclusive dentro de @media). */
function declarations(css: string) {
  const found: { selector: string; property: string; value: string }[] = [];
  for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = rule[1]!.trim();
    for (const declaration of rule[2]!.split(";")) {
      const separator = declaration.indexOf(":");
      if (separator < 0) continue;
      found.push({
        selector,
        property: declaration.slice(0, separator).trim().toLowerCase(),
        value: declaration.slice(separator + 1).trim(),
      });
    }
  }
  return found;
}

/**
 * Sombras internas deslocadas só na horizontal (`inset Npx 0 0 cor`) desenham faixa
 * lateral; devolve as que não usam cor neutra.
 */
function coloredLateralInsetShadows(value: string) {
  return value
    .split(/,(?![^(]*\))/)
    .map((shadow) => shadow.trim())
    .filter((shadow) => {
      const match =
        /^inset\s+(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?\s+(.*)$/.exec(shadow);
      return (
        match !== null &&
        Number(match[1]) !== 0 &&
        Number(match[2]) === 0 &&
        !isNeutral(match[3]!)
      );
    });
}

describe("sem faixa lateral colorida (QV10)", () => {
  it("nenhuma borda lateral colorida nos estilos", () => {
    const offenders = cssFiles.flatMap(({ file, css }) =>
      declarations(css)
        .filter(({ property }) =>
          /^border-(left|right|inline|inline-start|inline-end)(-color)?$/.test(
            property,
          ),
        )
        .filter(({ value }) => !isNeutral(value))
        .map(
          ({ selector, property, value }) =>
            `${file}: ${selector} { ${property}: ${value} }`,
        ),
    );
    expect(offenders).toEqual([]);
  });

  it("nenhuma sombra interna lateral colorida nos estilos", () => {
    const offenders = cssFiles.flatMap(({ file, css }) =>
      declarations(css)
        .filter(({ property }) => property === "box-shadow")
        .flatMap(({ selector, value }) =>
          coloredLateralInsetShadows(value).map(
            (shadow) => `${file}: ${selector} { box-shadow: ${shadow} }`,
          ),
        ),
    );
    expect(offenders).toEqual([]);
  });

  it("a barra colorida da Agenda de hoje (cor do profissional) não existe mais", () => {
    for (const { file, css } of cssFiles) {
      expect(css, file).not.toContain(".appointment-line");
    }
    for (const component of [
      "shared/components/AppointmentRow.tsx",
      "features/dashboard/DashboardGroupSessionRow.tsx",
    ]) {
      expect(
        readFileSync(`${srcDir}/${component}`, "utf8"),
        component,
      ).not.toContain("appointment-line");
    }
  });

  it("o detector reprova faixa lateral colorida e aceita divisor neutro", () => {
    const sample = `
      .a { border-left: 4px solid var(--pro-color); }
      .b { box-shadow: inset 3px 0 0 var(--green); }
      .c { border-right: 1px solid var(--line); }
      .d { box-shadow: inset 1px 0 0 #ece9e2; }
      .e { box-shadow: inset 0 0 0 1px var(--green); }
      @media (max-width: 700px) { .f { border-inline-start: 2px solid #b44d36; } }
    `;
    const borders = declarations(sample).filter(
      ({ property, value }) =>
        /^border-(left|right|inline|inline-start|inline-end)(-color)?$/.test(
          property,
        ) && !isNeutral(value),
    );
    expect(borders.map(({ selector }) => selector)).toEqual([".a", ".f"]);
    const shadows = declarations(sample)
      .filter(({ property }) => property === "box-shadow")
      .filter(({ value }) => coloredLateralInsetShadows(value).length > 0);
    expect(shadows.map(({ selector }) => selector)).toEqual([".b"]);
  });
});
