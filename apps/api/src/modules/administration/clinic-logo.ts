import { DomainError } from "../../repository.js";
import { inspectClinicalAttachment } from "../clinical/clinical-integrity.js";

/** Tamanho máximo do logotipo do estúdio (depois de decodificado). */
export const CLINIC_LOGO_MAX_BYTES = 2 * 1024 * 1024;

const invalidLogo = () =>
  new DomainError(
    "CLINIC_LOGO_INVALID",
    "Use um logotipo PNG, JPEG, WebP ou SVG válido.",
    400,
  );

/**
 * SVG aparece sem login (tela de login, favicon): só desenho estático. Recusa script,
 * atributos de evento, `javascript:`, conteúdo HTML embutido, entidades e referências
 * externas (o navegador não carrega nada de fora quando o logo vira `<img>`).
 */
const unsafeSvg = [
  /<script\b/i,
  /<foreignObject\b/i,
  /<!ENTITY\b/i,
  /<!DOCTYPE\b/i,
  /<(?:iframe|embed|object)\b/i,
  /\son[a-z]+\s*=/i,
  /javascript\s*:/i,
  /(?:href|src)\s*=\s*["'](?!\s*(?:#|data:image\/(?:png|jpeg|webp);))/i,
  /url\((?!\s*["']?\s*#)/i,
  /@import\b/i,
];

function inspectSvg(content: Buffer) {
  const text = content.toString("utf8");
  if (!/^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(text))
    throw invalidLogo();
  if (!/<\/svg>\s*$/i.test(text) || unsafeSvg.some((rule) => rule.test(text)))
    throw invalidLogo();
}

function inspectWebp(content: Buffer) {
  if (
    content.length < 12 ||
    content.toString("ascii", 0, 4) !== "RIFF" ||
    content.toString("ascii", 8, 12) !== "WEBP"
  )
    throw invalidLogo();
}

/** Confere tamanho e conteúdo do logotipo enviado como data URL (PNG, JPEG, WebP ou SVG). */
export function inspectClinicLogo(dataUrl: string) {
  const match =
    /^data:image\/(png|jpeg|webp|svg\+xml);base64,([A-Za-z0-9+/]+={0,2})$/.exec(
      dataUrl,
    );
  if (!match) throw invalidLogo();
  const [, format, base64] = match as unknown as [string, string, string];
  const content = Buffer.from(base64, "base64");
  if (content.length > CLINIC_LOGO_MAX_BYTES)
    throw new DomainError(
      "CLINIC_LOGO_TOO_LARGE",
      "O logotipo pode ter até 2 MB.",
      413,
    );
  if (format === "svg+xml") return inspectSvg(content);
  if (format === "webp") return inspectWebp(content);
  inspectClinicalAttachment({
    patientId: "00000000-0000-4000-8000-000000000000",
    fileName: "logotipo",
    mimeType: format === "png" ? "image/png" : "image/jpeg",
    sizeInBytes: content.length,
    contentBase64: base64,
  });
}
