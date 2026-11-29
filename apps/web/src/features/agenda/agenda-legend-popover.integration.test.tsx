import { readFileSync } from "node:fs";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../../App";
import { storedUser } from "../../test-support/legacy-fixtures";
import "../../test-support/legacy-setup";

// QV9: a legenda de status da agenda fica num painel suspenso atrás do botão "Legenda",
// sem quebrar a barra em várias linhas nem empurrar a grade.
const agendaCss = readFileSync(
  `${process.cwd()}/src/styles/05-agenda.css`,
  "utf8",
);

function rule(selector: string) {
  const start = agendaCss.indexOf(`\n${selector} {`);
  return agendaCss.slice(start, agendaCss.indexOf("}", start));
}

async function renderAgenda() {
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
  const startsAt = new Date();
  startsAt.setHours(9, 0, 0, 0);
  const endsAt = new Date(startsAt);
  endsAt.setHours(10);
  vi.mocked(fetch).mockImplementation(async (input) => {
    const body = String(input).includes("/appointments?")
      ? [
          {
            id: "a1",
            patientName: "Helena Almeida",
            status: "scheduled",
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
            serviceName: "Pilates",
            roomName: "Estúdio",
          },
        ]
      : [];
    return { ok: true, status: 200, json: async () => body } as Response;
  });
  render(
    <MemoryRouter initialEntries={["/agenda"]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findAllByText("Helena Almeida");
}

describe("agenda status legend popover", () => {
  it("opens the legend from the Legenda button and closes with Esc or a click outside", async () => {
    await renderAgenda();
    const button = screen.getByRole("button", { name: "Legenda" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByRole("list", { name: "Legenda dos status" }),
    ).not.toBeInTheDocument();

    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    const legend = screen.getByRole("list", { name: "Legenda dos status" });
    expect(button).toHaveAttribute("aria-controls", legend.id);
    expect(
      within(legend)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Agendado",
      "Confirmado",
      "Finalizado",
      "Falta ou ausência",
      "Cancelado",
    ]);

    // Clique dentro do painel não fecha.
    fireEvent.mouseDown(legend);
    expect(legend).toBeInTheDocument();

    // Esc fecha e devolve o foco ao botão.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("list", { name: "Legenda dos status" }),
    ).not.toBeInTheDocument();
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();

    // Clique fora fecha.
    fireEvent.click(button);
    expect(
      screen.getByRole("list", { name: "Legenda dos status" }),
    ).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(
      screen.queryByRole("list", { name: "Legenda dos status" }),
    ).not.toBeInTheDocument();
  });

  it("floats over the agenda instead of taking room in the toolbar", () => {
    expect(rule(".agenda-legend-popover")).toContain("position: relative");
    const panel = rule(".agenda-status-legend");
    expect(panel).toContain("position: absolute");
    expect(panel).toContain("z-index");
    expect(panel).toContain("white-space: nowrap");
  });
});
