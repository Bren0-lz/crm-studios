import { PRODUCT_NAME } from "@crm/contracts";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api";
import { Logo } from "./Logo";

const branding = (demoMode: boolean) => ({
  name: "Estúdio Bem-Estar",
  logoDataUrl: "",
  timezone: "America/Sao_Paulo",
  demoMode,
});

describe("Logo", () => {
  beforeEach(() => localStorage.setItem("crm.auth.token", "token"));
  afterEach(() => localStorage.clear());

  it("mostra o nome do produto e o selo só no ambiente de demonstração", async () => {
    vi.spyOn(api, "clinicBranding").mockResolvedValue(branding(true));
    render(<Logo />);
    expect(await screen.findByText("Demonstração")).toBeInTheDocument();
    expect(
      screen.getByText(PRODUCT_NAME, { selector: ".brand-name" }),
    ).toBeInTheDocument();
  });

  it("não mostra o selo fora do ambiente de demonstração", async () => {
    vi.spyOn(api, "clinicBranding").mockResolvedValue(branding(false));
    render(<Logo />);
    expect(
      await screen.findByLabelText("Estúdio Bem-Estar"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Demonstração")).not.toBeInTheDocument();
  });

  it("usa o logotipo do estúdio como ícone da aba", async () => {
    const logoDataUrl = "data:image/png;base64,iVBORw0KGgo=";
    vi.spyOn(api, "clinicBranding").mockResolvedValue({
      ...branding(false),
      logoDataUrl,
    });
    render(<Logo />);
    await waitFor(() =>
      expect(document.head.querySelector('link[rel="icon"]')).toHaveAttribute(
        "href",
        logoDataUrl,
      ),
    );
    document.head.querySelector('link[rel="icon"]')?.remove();
  });

  it("em recibos e documentos mostra o nome do estúdio, sem o selo", async () => {
    vi.spyOn(api, "clinicBranding").mockResolvedValue(branding(true));
    render(<Logo studioName="Estúdio do recibo" />);
    expect(
      await screen.findByText("Estúdio Bem-Estar", { selector: ".brand-name" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(PRODUCT_NAME)).not.toBeInTheDocument();
    expect(screen.queryByText("Demonstração")).not.toBeInTheDocument();
  });
});
