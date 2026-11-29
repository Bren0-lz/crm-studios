import { type ClinicBranding, PRODUCT_NAME } from "@crm/contracts";
import { useEffect, useState } from "react";
import { hasSession, api } from "../../api";
import { applyStudioFavicon } from "../lib/favicon";
import { initials } from "../lib/formatting";

/**
 * Marca no topo. Sem `studioName`: marca do produto (login e menu), com o selo
 * "Demonstração" no ambiente de demonstração. Com `studioName` (recibos, documentos):
 * nome do estúdio cadastrado, nunca o do produto.
 */
export function Logo({
  compactMark = false,
  studioName,
}: {
  compactMark?: boolean;
  studioName?: string;
}) {
  const [branding, setBranding] = useState<Pick<
    ClinicBranding,
    "name" | "logoDataUrl" | "demoMode"
  > | null>(null);
  useEffect(() => {
    if (!hasSession()) return;
    let alive = true;
    const load = () => {
      api
        .clinicBranding()
        .then((data) => {
          if (!alive) return;
          setBranding(data);
          applyStudioFavicon(data.logoDataUrl);
        })
        .catch(() => {});
    };
    load();
    window.addEventListener("crm:branding-updated", load);
    return () => {
      alive = false;
      window.removeEventListener("crm:branding-updated", load);
    };
  }, []);
  const isStudio = studioName !== undefined;
  const name = isStudio ? branding?.name || studioName : PRODUCT_NAME;
  return (
    <div
      className="brand"
      aria-label={isStudio ? name : branding?.name || PRODUCT_NAME}
    >
      {branding?.logoDataUrl ? (
        <img
          className="clinic-logo"
          src={branding.logoDataUrl}
          alt={branding.name}
        />
      ) : (
        <>
          <span className="brand-name">{name}</span>
          {compactMark && (
            <span className="brand-monogram" aria-hidden="true">
              {initials(branding?.name || PRODUCT_NAME)}
            </span>
          )}
        </>
      )}
      {!isStudio && branding?.demoMode && (
        <span className="status-pill demo-badge">Demonstração</span>
      )}
    </div>
  );
}
