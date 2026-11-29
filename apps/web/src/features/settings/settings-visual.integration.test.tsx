import { readFileSync } from "node:fs";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { clinicId, setupApi } from "../../test-support/api-server";
import { open } from "../../test-support/workflow-ui";

// QV8: Configurações usa o mesmo PageHeader das outras páginas, e a lista de Serviços e
// salas mostra a duração do serviço com botões compactos (o serviço não tem preço: AP1).
const settingsCss = readFileSync(
  `${process.cwd()}/src/styles/08-settings.css`,
  "utf8",
);

describe("acabamento de Configurações (QV8)", () => {
  it("usa o PageHeader padrão, sem sobretítulo nem tamanho próprio", async () => {
    await setupApi();
    open("/configuracoes");
    const title = await screen.findByRole("heading", {
      level: 1,
      name: "Configurações",
    });
    const header = title.closest(".page-header")!;
    expect(header).not.toBeNull();
    expect(header.querySelector(".eyebrow")).toBeNull();
    expect(header).toHaveTextContent(
      "Organize sua operação e personalize os detalhes do estúdio.",
    );
    expect(settingsCss).not.toMatch(/\.settings-page\s+\.page-header/);
  });

  it("lista serviços com duração, sem preço, e ações em button-sm", async () => {
    const { repository } = await setupApi();
    await repository.createService(clinicId, {
      name: "TESTE Reformer",
      durationMinutes: 50,
    });
    open("/configuracoes?secao=servicos");
    const section = await screen.findByRole("tabpanel", {
      name: "Serviços e salas",
    });
    const row = (
      await within(section).findByText("TESTE Reformer", { exact: true })
    ).closest(".table-row") as HTMLElement;
    expect(row).toHaveTextContent("50 min");
    expect(row).not.toHaveTextContent("R$");
    expect(
      within(row).getByRole("button", { name: "Editar cadastro" }),
    ).toHaveClass("secondary-button", "button-sm");

    fireEvent.click(within(section).getByRole("tab", { name: "Salas" }));
    const edits = await within(section).findAllByRole("button", {
      name: "Editar cadastro",
    });
    for (const edit of edits) expect(edit).toHaveClass("button-sm");
  });
});
