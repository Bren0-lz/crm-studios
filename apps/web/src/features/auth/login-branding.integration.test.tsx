import { PRODUCT_NAME } from "@crm/contracts";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api";
import { LoginPage } from "./LoginPage";

const logo =
  "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=";
const favicon = () =>
  document.head.querySelector<HTMLLinkElement>('link[rel="icon"]');

function renderLogin() {
  render(
    <MemoryRouter>
      <LoginPage onLogin={() => undefined} />
    </MemoryRouter>,
  );
}

// EN8: logotipo do estúdio no login e no ícone da aba.
describe("marca do estúdio no login", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    favicon()?.remove();
  });

  it("mostra o logotipo e o nome do estúdio e usa o logotipo como ícone da aba", async () => {
    vi.spyOn(api, "publicBranding").mockResolvedValue({
      name: "Estúdio Bem-Estar",
      logoDataUrl: logo,
    });
    renderLogin();
    const image = await screen.findByRole("img", {
      name: "Logotipo Estúdio Bem-Estar",
    });
    expect(image).toHaveAttribute("src", logo);
    expect(image).toHaveClass("login-studio-logo");
    expect(
      screen.getByText("Estúdio Bem-Estar", { selector: ".brand-name" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(PRODUCT_NAME)).not.toBeInTheDocument();
    expect(favicon()).toHaveAttribute("href", logo);
    expect(favicon()).toHaveAttribute("type", "image/svg+xml");
  });

  it("sem logotipo fica a marca do produto e o ícone padrão", async () => {
    const request = vi.spyOn(api, "publicBranding").mockResolvedValue({
      name: "Estúdio Bem-Estar",
      logoDataUrl: "",
    });
    renderLogin();
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(
      screen.getByText(PRODUCT_NAME, { selector: ".brand-name" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(favicon()).toBeNull();
  });

  it("se a marca não carregar, o login segue com a marca do produto", async () => {
    const request = vi
      .spyOn(api, "publicBranding")
      .mockRejectedValue(new Error("offline"));
    renderLogin();
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(
      screen.getByText(PRODUCT_NAME, { selector: ".brand-name" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Acesse seu estúdio" }),
    ).toBeInTheDocument();
  });
});
