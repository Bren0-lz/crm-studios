import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import App from "../../App";
import "../../test-support/legacy-setup";

describe("application shell", () => {
  it("shows the login when there is no session", () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("heading", { name: "Acesse seu estúdio" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Organiza Studios")).toBeInTheDocument();
    expect(
      screen.getByText("Organiza Studios", { selector: ".brand-name" }),
    ).toBeInTheDocument();
    expect(document.querySelector(".brand-mark")).toBeNull();
    expect(screen.getByLabelText("E-mail")).toHaveValue("");
    expect(screen.getByLabelText("Senha")).toHaveValue("");
    expect(screen.queryByText(/Admin@123/)).not.toBeInTheDocument();
    expect(
      screen.queryByText("Acesso de demonstração"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Ambiente de demonstração|Dados fictícios/),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/^movimenta$/i)).not.toBeInTheDocument();
  });

  it("shows and hides the password with the eye button", () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>,
    );
    const password = screen.getByLabelText("Senha");
    fireEvent.change(password, { target: { value: "Segredo123" } });
    expect(password).toHaveAttribute("type", "password");

    fireEvent.click(screen.getByRole("button", { name: "Mostrar senha" }));
    expect(password).toHaveAttribute("type", "text");
    expect(password).toHaveValue("Segredo123");

    fireEvent.click(screen.getByRole("button", { name: "Ocultar senha" }));
    expect(password).toHaveAttribute("type", "password");
  });
});
