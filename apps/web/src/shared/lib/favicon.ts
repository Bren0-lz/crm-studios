/**
 * Ícone da aba do navegador: o logotipo do estúdio, quando cadastrado. Sem logotipo, o
 * ícone criado aqui sai e o navegador volta ao padrão.
 */
export function applyStudioFavicon(logoDataUrl: string) {
  const current = document.head.querySelector<HTMLLinkElement>(
    'link[rel="icon"][data-studio-logo]',
  );
  if (!logoDataUrl) {
    current?.remove();
    return;
  }
  const link = current ?? document.createElement("link");
  link.rel = "icon";
  link.dataset.studioLogo = "";
  link.type = /^data:([^;,]+)/.exec(logoDataUrl)?.[1] ?? "";
  link.href = logoDataUrl;
  if (!current) document.head.append(link);
}
