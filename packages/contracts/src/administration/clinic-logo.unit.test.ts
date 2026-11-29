import { describe, expect, it } from "vitest";
import { clinicSettingsInputSchema } from "./model.js";

const settings = (logoDataUrl: string) =>
  clinicSettingsInputSchema.safeParse({
    name: "Estúdio Bem-Estar",
    timezone: "America/Sao_Paulo",
    logoDataUrl,
  });

// EN8: o logotipo aceita PNG, JPEG, WebP e SVG (o conteúdo é conferido na API).
describe("logotipo do estúdio", () => {
  it.each(["png", "jpeg", "webp", "svg+xml"])("aceita image/%s", (type) => {
    expect(settings(`data:image/${type};base64,AAAA`).success).toBe(true);
  });

  it.each(["gif", "svg", "html"])("recusa image/%s", (type) => {
    expect(settings(`data:image/${type};base64,AAAA`).success).toBe(false);
  });
});
