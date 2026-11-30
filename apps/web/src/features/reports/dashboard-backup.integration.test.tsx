import type { PermissionKey } from "@crm/contracts";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../../App";
import { api } from "../../api";
import { withPermissions } from "../../test-support/legacy-fixtures";
import "../../test-support/legacy-setup";

function session(permissions: PermissionKey[]) {
  localStorage.setItem("crm.auth.token", "test-token");
  localStorage.setItem(
    "crm.auth.user",
    JSON.stringify(
      withPermissions({
        id: "22222222-2222-4222-8222-222222222222",
        fullName: "Gestora",
        email: "gestora@example.com",
        role: "user",
        modules: ["reports"],
        editModules: [],
        permissions,
      }),
    ),
  );
  vi.mocked(fetch).mockResolvedValue({
    ok: false,
    status: 503,
    json: async () => ({ message: "Dados indisponíveis" }),
  } as Response);
}

function open() {
  render(
    <MemoryRouter initialEntries={["/relatorios"]}>
      <App />
    </MemoryRouter>,
  );
}

function apply(from: string, to: string) {
  fireEvent.change(screen.getByLabelText("De"), { target: { value: from } });
  fireEvent.change(screen.getByLabelText("Até"), { target: { value: to } });
  fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
}

const originalCreate = URL.createObjectURL,
  originalRevoke = URL.revokeObjectURL;
afterEach(() => {
  URL.createObjectURL = originalCreate;
  URL.revokeObjectURL = originalRevoke;
});

describe("backup do painel em Excel", () => {
  it("baixa o backup do período aplicado e recusa período acima de 31 dias", async () => {
    session([
      "reports.view",
      "reports.management",
      "reports.management_export",
    ]);
    const backup = vi
      .spyOn(api, "dashboardBackupXlsx")
      .mockResolvedValue(new Blob(["xlsx"]));
    URL.createObjectURL = vi.fn(() => "blob:backup");
    URL.revokeObjectURL = vi.fn();
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    open();
    fireEvent.click(await screen.findByRole("tab", { name: "Indicadores" }));
    apply("2026-11-01", "2026-12-01");
    const button = await screen.findByRole("button", {
      name: "Baixar backup (Excel)",
    });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() =>
      expect(backup).toHaveBeenCalledWith("2026-11-01", "2026-12-01"),
    );
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(
      screen.queryByText(/O backup em Excel aceita/),
    ).not.toBeInTheDocument();

    apply("2026-11-01", "2026-12-02");
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Baixar backup (Excel)" }),
      ).toBeDisabled(),
    );
    expect(
      screen.getByText("O backup em Excel aceita períodos de até 31 dias."),
    ).toBeInTheDocument();
    expect(backup).toHaveBeenCalledTimes(1);
  });

  it("mostra o erro da API sem sair da tela", async () => {
    session([
      "reports.view",
      "reports.management",
      "reports.management_export",
    ]);
    // O relatório gerencial ainda carregando: o erro mostrado é o do backup.
    vi.spyOn(api, "managementReport").mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, "dashboardBackupXlsx").mockRejectedValue(
      new Error("Escolha um período de até 31 dias para o backup."),
    );
    open();
    fireEvent.click(await screen.findByRole("tab", { name: "Indicadores" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Baixar backup (Excel)" }),
    );
    expect(
      await screen.findByText(
        "Escolha um período de até 31 dias para o backup.",
      ),
    ).toBeInTheDocument();
  });

  it("sem a permissão de exportar não mostra o botão", async () => {
    session(["reports.view", "reports.management"]);
    open();
    fireEvent.click(await screen.findByRole("tab", { name: "Indicadores" }));
    await screen.findByText("Como o estúdio foi no período");
    expect(
      screen.queryByRole("button", { name: "Baixar backup (Excel)" }),
    ).not.toBeInTheDocument();
  });
});
