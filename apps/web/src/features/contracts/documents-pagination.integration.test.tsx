import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../../App";
import { documentListResponse } from "../../test-support/document-list";
import { storedUser } from "../../test-support/legacy-fixtures";
import "../../test-support/legacy-setup";

// PG6: a página Contratos pede cada página ao servidor, sem o texto, e o corpo só ao abrir.
describe("documents pagination on the server", () => {
  it("asks the server for each page, goes back to page 1 on a filter and loads the body on open", async () => {
    localStorage.setItem("crm.auth.token", "test-token");
    localStorage.setItem(
      "crm.auth.user",
      storedUser({
        id: "22222222-2222-4222-8222-222222222222",
        fullName: "Aryana Dutra",
        email: "admin@movimenta.local",
        role: "owner",
      }),
    );
    const start = Date.parse("2026-11-01T12:00:00.000Z");
    const documents = Array.from({ length: 30 }, (_, index) => ({
      id: `55555555-5555-4555-8555-${String(index).padStart(12, "0")}`,
      clinicId: "11111111-1111-4111-8111-111111111111",
      templateId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      patientId: "99999999-9999-4999-8999-999999999999",
      patientName: `Cliente ${String(index + 1).padStart(2, "0")}`,
      title: "Contrato de prestação de serviços",
      // Os 3 primeiros usam outro modelo.
      templateName: index < 3 ? "Termo de imagem" : "Contrato padrão",
      templateVersion: 1,
      snapshotBody: `Texto do contrato da Cliente ${index + 1}`,
      status: index < 3 ? "issued" : "draft",
      // Do mais recente (Cliente 01) para o mais antigo.
      createdAt: new Date(start - index * 60000).toISOString(),
      updatedAt: new Date(start - index * 60000).toISOString(),
    }));
    const urls: string[] = [];
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      urls.push(String(input));
      const body = documentListResponse(input, init, documents) ?? [];
      return { ok: true, status: 200, json: async () => body } as Response;
    });
    render(
      <MemoryRouter initialEntries={["/contratos"]}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Cliente 01")).toBeInTheDocument();
    expect(
      screen.getByText("Página 1 de 2 · 30 documentos"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Cliente 26")).not.toBeInTheDocument();
    // A tela não baixa mais a lista inteira de documentos.
    expect(urls.some((url) => /\/documents(\?|$)/.test(url))).toBe(false);
    expect(
      urls.some((url) => url.endsWith("/documents/page?offset=0&limit=25")),
    ).toBe(true);
    expect(urls.some((url) => url.endsWith("/documents/filter-options"))).toBe(
      true,
    );

    fireEvent.click(screen.getByRole("button", { name: /Próxima/ }));
    expect(await screen.findByText("Cliente 26")).toBeInTheDocument();
    expect(
      screen.getByText("Página 2 de 2 · 30 documentos"),
    ).toBeInTheDocument();
    expect(
      urls.some((url) => url.endsWith("/documents/page?offset=25&limit=25")),
    ).toBe(true);

    // Filtro novo: o servidor conta de novo e a lista volta à página 1.
    fireEvent.change(screen.getByLabelText("Modelo"), {
      target: { value: "Termo de imagem" },
    });
    expect(await screen.findByText("Cliente 03")).toBeInTheDocument();
    expect(screen.queryByText(/Página \d de/)).not.toBeInTheDocument();
    expect(screen.getByText("3 de 30")).toBeInTheDocument();
    expect(
      urls.some((url) =>
        url.endsWith(
          "/documents/page?template=Termo+de+imagem&offset=0&limit=25",
        ),
      ),
    ).toBe(true);

    // O texto só é pedido ao abrir o documento.
    fireEvent.click(
      screen.getByRole("button", {
        name: "Ver detalhes de Contrato de prestação de serviços · Cliente 02",
      }),
    );
    const details = await screen.findByRole("dialog", {
      name: "Contrato de prestação de serviços",
    });
    expect(
      urls.some((url) => url.endsWith(`/documents/${documents[1]!.id}`)),
    ).toBe(true);
    fireEvent.click(within(details).getByText("Ver conteúdo"));
    expect(
      within(details).getByText("Texto do contrato da Cliente 2"),
    ).toBeInTheDocument();
  });
});
