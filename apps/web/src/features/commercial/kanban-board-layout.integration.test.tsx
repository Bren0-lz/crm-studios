import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../../App";
import { storedUser } from "../../test-support/legacy-fixtures";
import "../../test-support/legacy-setup";
import {
  isLeadBoardUrl,
  leadBoardResponse,
} from "../../test-support/lead-board";

const commercialCss = readFileSync(
  `${process.cwd()}/src/styles/10-commercial-communications.css`,
  "utf8",
);

function rule(selector: string) {
  const start = commercialCss.indexOf(`${selector} {`);
  return commercialCss.slice(start, commercialCss.indexOf("}", start));
}

const spies: Array<{ mockRestore: () => void }> = [];
afterEach(() => {
  for (const spy of spies.splice(0)) spy.mockRestore();
  delete (HTMLElement.prototype as Partial<HTMLElement>).scrollBy;
});

function renderBoard() {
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
  vi.mocked(fetch).mockImplementation(async (input) => {
    const body = isLeadBoardUrl(input)
      ? leadBoardResponse(input, [
          {
            id: "l1",
            clinicId: "c1",
            fullName: "Lead Novo",
            phone: "11999990000",
            source: "Instagram",
            interest: "Pilates",
            stage: "new_contact",
            tags: [],
            openTasks: 0,
            overdueTasks: 0,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ])
      : [];
    return { ok: true, status: 200, json: async () => body } as Response;
  });
  render(
    <MemoryRouter initialEntries={["/comercial"]}>
      <App />
    </MemoryRouter>,
  );
}

describe("commercial board layout", () => {
  it("keeps every stage on one scrollable row with the horizontal bar in view", async () => {
    const board = rule(".kanban-board");
    expect(board).toContain("grid-auto-flow: column");
    expect(board).toMatch(/grid-auto-columns: minmax\(/);
    expect(board).not.toContain("grid-template-columns");
    expect(board).toContain("overflow-x: scroll");
    expect(board).toContain("max-height");
    // QV9: a coluna também tem largura mínima própria (não espreme).
    expect(rule(".kanban-column")).toMatch(
      /min-width: calc\(var\(--space-8\) \* 4\)/,
    );

    renderBoard();
    await screen.findByText("Lead Novo");
    const columns = Array.from(
      document.querySelectorAll(".kanban-board > .kanban-column header strong"),
    ).map((item) => item.textContent);
    expect(columns).toEqual([
      "Novos",
      "Em contato",
      "Avaliação",
      "Proposta",
      "Ganhos",
      "Perdidos",
    ]);
  });

  it("shows edge buttons while there are stages out of view and scrolls one column", async () => {
    // jsdom não faz layout: o quadro finge 1600px de conteúdo em 800px de largura.
    let scrollLeft = 0;
    const scrollBy = vi.fn(function (
      this: HTMLElement,
      options: ScrollToOptions,
    ) {
      scrollLeft = Math.max(0, Math.min(800, scrollLeft + (options.left ?? 0)));
      this.dispatchEvent(new Event("scroll"));
    });
    const isBoard = (element: HTMLElement) =>
      element.classList.contains("kanban-board");
    spies.push(
      vi
        .spyOn(HTMLElement.prototype, "scrollWidth", "get")
        .mockImplementation(function (this: HTMLElement) {
          return isBoard(this) ? 1600 : 0;
        }),
      vi
        .spyOn(HTMLElement.prototype, "clientWidth", "get")
        .mockImplementation(function (this: HTMLElement) {
          return isBoard(this) ? 800 : 0;
        }),
      vi
        .spyOn(HTMLElement.prototype, "offsetWidth", "get")
        .mockImplementation(function (this: HTMLElement) {
          return this.classList.contains("kanban-column") ? 256 : 0;
        }),
      vi
        .spyOn(Element.prototype, "scrollLeft", "get")
        .mockImplementation(function (this: Element) {
          return this.classList.contains("kanban-board") ? scrollLeft : 0;
        }),
    );
    Object.defineProperty(HTMLElement.prototype, "scrollBy", {
      configurable: true,
      value: scrollBy,
    });

    renderBoard();
    await screen.findByText("Lead Novo");
    const board = document.querySelector<HTMLElement>(".kanban-board")!;
    expect(board.parentElement).toHaveClass("kanban-board-frame");
    // No início: só há etapas à direita.
    const next = await screen.findByRole("button", { name: "Próximas etapas" });
    expect(
      screen.queryByRole("button", { name: "Etapas anteriores" }),
    ).not.toBeInTheDocument();

    fireEvent.click(next);
    expect(scrollBy).toHaveBeenCalledTimes(1);
    // Uma coluna por clique (256px de largura no teste).
    expect(scrollBy.mock.calls[0]![0].left).toBe(256);
    // No meio: as duas setas.
    const previous = await screen.findByRole("button", {
      name: "Etapas anteriores",
    });
    expect(
      screen.getByRole("button", { name: "Próximas etapas" }),
    ).toBeInTheDocument();

    // No fim: só a seta para voltar.
    act(() => {
      scrollLeft = 800;
      board.dispatchEvent(new Event("scroll"));
    });
    expect(
      screen.queryByRole("button", { name: "Próximas etapas" }),
    ).not.toBeInTheDocument();
    fireEvent.click(previous);
    expect(scrollBy.mock.calls[1]![0].left).toBe(-256);
  });

  it("hides the edge buttons when every stage fits", async () => {
    renderBoard();
    await screen.findByText("Lead Novo");
    expect(
      screen.queryByRole("button", { name: "Próximas etapas" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Etapas anteriores" }),
    ).not.toBeInTheDocument();
  });

  it("styles the edge buttons over the board edges", () => {
    expect(rule(".kanban-board-frame")).toContain("position: relative");
    expect(rule(".kanban-scroll-button")).toContain("position: absolute");
  });
});
