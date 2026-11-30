import {
  legacyPermissions,
  type Appointment,
  type AppModule,
  type DashboardViewSummary,
} from "@crm/contracts";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../../App";
import "../../test-support/legacy-setup";
import { pendingFinalizationResponse } from "../../test-support/pending-list";

afterEach(() => {
  vi.useRealTimers();
});

function appointment(
  id: string,
  patientName: string,
  status: Appointment["status"],
  startsAt: Date,
): Appointment {
  return {
    id,
    clinicId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    patientId: `${id}-patient`,
    professionalId: "p1",
    roomId: "r1",
    serviceId: "s1",
    startsAt: startsAt.toISOString(),
    endsAt: new Date(startsAt.getTime() + 50 * 60_000).toISOString(),
    visitType: "regular",
    status,
    patientName,
    professionalName: "Dra. Ana Martins",
    professionalColor: "#2f7d6d",
    roomName: "Sala 1",
    serviceName: "Pilates",
    createdAt: "2026-10-01T12:00:00.000Z",
    updatedAt: "2026-10-01T12:00:00.000Z",
  };
}

function signIn(modules: string[], editModules: string[]) {
  localStorage.setItem("crm.auth.token", "test-token");
  localStorage.setItem(
    "crm.auth.user",
    JSON.stringify({
      id: "55555555-5555-4555-8555-555555555555",
      fullName: "Rita Recepção",
      email: "rita@movimenta.local",
      role: "user",
      modules,
      editModules,
      // A recepção vê a agenda de todos (concedido pela migração 0094).
      permissions: [
        ...legacyPermissions(
          "user",
          modules as AppModule[],
          editModules as AppModule[],
        ),
        "agenda.view_all",
      ],
    }),
  );
}

const dashboard: DashboardViewSummary = {
  date: "2026-10-12",
  appointmentsToday: 0,
  nonCancelledAppointmentsToday: 0,
  pendingToday: 0,
  awaitingConfirmationToday: 0,
  completedToday: 0,
  noShowsThisMonth: 0,
  nextAppointments: [],
  pendingFinalization: 2,
};

describe("appointments pending finalization", () => {
  it("links the dashboard card to the list and marks the selected ones as completed", async () => {
    signIn(["agenda"], ["agenda"]);
    let pending = [
      appointment(
        "a1",
        "Paula Pendente",
        "confirmed",
        new Date("2026-10-01T13:00:00Z"),
      ),
      appointment(
        "a2",
        "Otávio Esquecido",
        "scheduled",
        new Date("2026-10-10T13:00:00Z"),
      ),
    ];
    const patches: Array<{ url: string; body: unknown }> = [];
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as { status: string };
        patches.push({ url, body });
        const id = url.split("/").at(-2)!;
        const updated = pending.find((item) => item.id === id)!;
        pending = pending.filter((item) => item.id !== id);
        return {
          ok: true,
          status: 200,
          json: async () => ({ ...updated, status: body.status }),
        } as Response;
      }
      const body = url.includes("/dashboard")
        ? { ...dashboard, pendingFinalization: pending.length }
        : (pendingFinalizationResponse(url, pending) ??
          (url.includes("/appointments/pending-finalization") ? pending : []));
      return { ok: true, status: 200, json: async () => body } as Response;
    });
    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("heading", {
        name: "Atendimentos a finalizar (2)",
      }),
    ).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Finalizar atendimentos/ });
    expect(link).toHaveAttribute("href", "/agenda/a-finalizar");
    fireEvent.click(link);

    const list = await screen.findByRole("list", {
      name: "Atendimentos a finalizar",
    });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(within(list).getAllByText("Pendente de finalização")).toHaveLength(
      2,
    );
    const complete = screen.getByRole("button", {
      name: "Marcar como realizados",
    });
    expect(complete).toBeDisabled();
    fireEvent.click(
      screen.getByRole("checkbox", { name: /Selecionar Paula Pendente/ }),
    );
    expect(screen.getByText("1 selecionado")).toBeInTheDocument();
    fireEvent.click(complete);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Marcar como realizados" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("checkbox", { name: /Selecionar Paula Pendente/ }),
      ).not.toBeInTheDocument(),
    );
    expect(patches).toEqual([
      {
        url: expect.stringContaining("/appointments/a1/status") as string,
        body: { status: "completed" },
      },
    ]);
    expect(
      screen.getByRole("checkbox", { name: /Selecionar Otávio Esquecido/ }),
    ).not.toBeChecked();
  });

  it("marks every selected appointment as a no-show in one action", async () => {
    signIn(["agenda"], ["agenda"]);
    let pending = [
      appointment(
        "a1",
        "Paula Pendente",
        "confirmed",
        new Date("2026-10-01T13:00:00Z"),
      ),
      appointment(
        "a2",
        "Otávio Esquecido",
        "scheduled",
        new Date("2026-10-10T13:00:00Z"),
      ),
    ];
    const patches: Array<{ url: string; body: unknown }> = [];
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as { status: string };
        patches.push({ url, body });
        const id = url.split("/").at(-2)!;
        const updated = pending.find((item) => item.id === id)!;
        pending = pending.filter((item) => item.id !== id);
        return {
          ok: true,
          status: 200,
          json: async () => ({ ...updated, status: body.status }),
        } as Response;
      }
      const body =
        pendingFinalizationResponse(url, pending) ??
        (url.includes("/appointments/pending-finalization") ? pending : []);
      return { ok: true, status: 200, json: async () => body } as Response;
    });
    render(
      <MemoryRouter initialEntries={["/agenda/a-finalizar"]}>
        <App />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByLabelText("Selecionar todos"));
    expect(screen.getByText("2 selecionados")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Marcar falta" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Marcar falta" }),
    );
    expect(await screen.findByText("Nada a finalizar")).toBeInTheDocument();
    expect(patches.map((item) => item.body)).toEqual([
      { status: "no_show" },
      { status: "no_show" },
    ]);
  });

  it("shows the refusal for an appointment that has not started and keeps it pending (QC3)", async () => {
    signIn(["agenda"], ["agenda"]);
    let pending = [
      appointment(
        "a1",
        "Paula Pendente",
        "confirmed",
        new Date("2026-10-01T13:00:00Z"),
      ),
      appointment(
        "a2",
        "Otávio Remarcado",
        "scheduled",
        new Date("2026-10-10T13:00:00Z"),
      ),
    ];
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (init?.method === "PATCH") {
        const id = url.split("/").at(-2)!;
        // a2 foi remarcado para o futuro por outra pessoa: a API recusa.
        if (id === "a2")
          return {
            ok: false,
            status: 409,
            json: async () => ({
              code: "APPOINTMENT_NOT_STARTED",
              message: "Disponível a partir de 19/10 às 09:45.",
            }),
          } as Response;
        const updated = pending.find((item) => item.id === id)!;
        pending = pending.filter((item) => item.id !== id);
        return {
          ok: true,
          status: 200,
          json: async () => ({ ...updated, status: "completed" }),
        } as Response;
      }
      const body =
        pendingFinalizationResponse(url, pending) ??
        (url.includes("/appointments/pending-finalization") ? pending : []);
      return { ok: true, status: 200, json: async () => body } as Response;
    });
    render(
      <MemoryRouter initialEntries={["/agenda/a-finalizar"]}>
        <App />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByLabelText("Selecionar todos"));
    fireEvent.click(
      screen.getByRole("button", { name: "Marcar como realizados" }),
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Marcar como realizados" }),
    );
    expect(
      await screen.findByText(
        "1 atendimento não pôde ser atualizado: Disponível a partir de 19/10 às 09:45.",
      ),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText("Paula Pendente")).not.toBeInTheDocument(),
    );
    expect(screen.getByText("Otávio Remarcado")).toBeInTheDocument();
  });

  it("filters by client, professional, status and period and acts only on the selected ones", async () => {
    signIn(["agenda"], ["agenda"]);
    let pending = [
      appointment(
        "a1",
        "Paula Pendente",
        "confirmed",
        new Date("2026-10-01T13:00:00Z"),
      ),
      {
        ...appointment(
          "a2",
          "Otávio Esquecido",
          "scheduled",
          new Date("2026-10-10T13:00:00Z"),
        ),
        professionalId: "p2",
        professionalName: "Beatriz Lima",
      },
      appointment(
        "a3",
        "Pâmela Prado",
        "scheduled",
        new Date("2026-10-12T13:00:00Z"),
      ),
    ];
    const patches: string[] = [];
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (init?.method === "PATCH") {
        const id = url.split("/").at(-2)!;
        patches.push(id);
        const updated = pending.find((item) => item.id === id)!;
        pending = pending.filter((item) => item.id !== id);
        return {
          ok: true,
          status: 200,
          json: async () => ({ ...updated, status: "completed" }),
        } as Response;
      }
      const body =
        pendingFinalizationResponse(url, pending) ??
        (url.includes("/appointments/pending-finalization") ? pending : []);
      return { ok: true, status: 200, json: async () => body } as Response;
    });
    render(
      <MemoryRouter initialEntries={["/agenda/a-finalizar"]}>
        <App />
      </MemoryRouter>,
    );
    const list = await screen.findByRole("list", {
      name: "Atendimentos a finalizar",
    });
    const filters = screen.getByRole("group", { name: "Filtros" });
    const rows = () => within(list).queryAllByRole("listitem");
    expect(rows()).toHaveLength(3);

    // Busca sem acento (no servidor, depois da digitação).
    fireEvent.change(within(filters).getByLabelText("Cliente"), {
      target: { value: "pa" },
    });
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(screen.getByText("2 exibidos com os filtros")).toBeInTheDocument();
    fireEvent.change(within(filters).getByLabelText("Situação"), {
      target: { value: "scheduled" },
    });
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(within(list).getByText("Pâmela Prado")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    await waitFor(() => expect(rows()).toHaveLength(3));

    fireEvent.change(within(filters).getByLabelText("Profissional"), {
      target: { value: "p2" },
    });
    await waitFor(() => expect(rows()).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    await waitFor(() => expect(rows()).toHaveLength(3));

    fireEvent.change(within(filters).getByLabelText("De"), {
      target: { value: "2026-10-05" },
    });
    fireEvent.change(within(filters).getByLabelText("Até"), {
      target: { value: "2026-10-11" },
    });
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(within(list).getByText("Otávio Esquecido")).toBeInTheDocument();
    fireEvent.change(within(filters).getByLabelText("Até"), {
      target: { value: "2026-10-06" },
    });
    expect(
      await screen.findByText("Nenhum atendimento encontrado"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));

    // Filtro novo limpa a seleção; a ação vale só para o que foi selecionado.
    fireEvent.click(await screen.findByLabelText("Selecionar todos"));
    expect(screen.getByText("3 selecionados")).toBeInTheDocument();
    fireEvent.change(within(filters).getByLabelText("Profissional"), {
      target: { value: "p2" },
    });
    await waitFor(() =>
      expect(
        within(
          screen.getByRole("list", { name: "Atendimentos a finalizar" }),
        ).queryAllByRole("listitem"),
      ).toHaveLength(1),
    );
    expect(screen.getByText("0 selecionados")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Selecionar todos"));
    expect(screen.getByText("1 selecionado")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Marcar como realizados" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText("1 atendimento selecionado"),
    ).toBeInTheDocument();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Marcar como realizados" }),
    );
    await waitFor(() =>
      expect(screen.queryByText("Otávio Esquecido")).not.toBeInTheDocument(),
    );
    expect(patches).toEqual(["a2"]);
  });

  it("paginates on the server: page 1 of 2, next asks offset 25 and a new filter goes back to page 1", async () => {
    signIn(["agenda"], ["agenda"]);
    const pending = Array.from({ length: 30 }, (_, index) =>
      appointment(
        `a${String(index).padStart(2, "0")}`,
        `Cliente ${String(index).padStart(2, "0")}`,
        index % 2 ? "scheduled" : "confirmed",
        new Date(Date.UTC(2026, 8, 1 + index, 13)),
      ),
    );
    const urls: string[] = [];
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      urls.push(url);
      const body = pendingFinalizationResponse(url, pending) ?? [];
      return { ok: true, status: 200, json: async () => body } as Response;
    });
    render(
      <MemoryRouter initialEntries={["/agenda/a-finalizar"]}>
        <App />
      </MemoryRouter>,
    );
    const rows = async (count: number) =>
      waitFor(() =>
        expect(
          within(
            screen.getByRole("list", { name: "Atendimentos a finalizar" }),
          ).getAllByRole("listitem"),
        ).toHaveLength(count),
      );
    await rows(25);
    expect(
      screen.getByRole("heading", { name: "30 atendimentos" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Página 1 de 2/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Selecionar todos desta página"));
    expect(screen.getByText("25 selecionados")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Próxima/ }));
    await rows(5);
    expect(urls.some((url) => url.includes("offset=25"))).toBe(true);
    expect(screen.getByText(/Página 2 de 2/)).toBeInTheDocument();
    // A seleção da página anterior continua.
    expect(screen.getByText("25 selecionados")).toBeInTheDocument();

    fireEvent.change(
      within(screen.getByRole("group", { name: "Filtros" })).getByLabelText(
        "Situação",
      ),
      { target: { value: "scheduled" } },
    );
    await rows(15);
    expect(screen.getByText(/Página 1 de 1/)).toBeInTheDocument();
    expect(urls.at(-1)).toContain("status=scheduled");
    expect(urls.at(-1)).toContain("offset=0");
  });

  it("lists without batch actions for read-only agenda access", async () => {
    signIn(["agenda"], []);
    const pending = [
      appointment(
        "a1",
        "Paula Pendente",
        "confirmed",
        new Date("2026-10-01T13:00:00Z"),
      ),
    ];
    vi.mocked(fetch).mockImplementation(async (input) => {
      const body = pendingFinalizationResponse(input, pending) ?? [];
      return { ok: true, status: 200, json: async () => body } as Response;
    });
    render(
      <MemoryRouter initialEntries={["/agenda/a-finalizar"]}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Paula Pendente")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Marcar como realizados" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("Seu acesso não permite registrar presença ou falta."),
    ).toBeInTheDocument();
  });

  it("shows the error when the list cannot be loaded", async () => {
    signIn(["agenda"], ["agenda"]);
    vi.mocked(fetch).mockImplementation(async (input) => {
      if (String(input).includes("/appointments/pending-finalization"))
        return {
          ok: false,
          status: 500,
          json: async () => ({
            code: "INTERNAL",
            message: "Falha ao carregar os atendimentos.",
          }),
        } as Response;
      return { ok: true, status: 200, json: async () => [] } as Response;
    });
    render(
      <MemoryRouter initialEntries={["/agenda/a-finalizar"]}>
        <App />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText("Falha ao carregar os atendimentos."),
    ).toBeInTheDocument();
  });

  it("badges past scheduled/confirmed blocks in day grid, week, month and list", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 14, 15, 0));
    signIn(["agenda"], ["agenda"]);
    const at = (hour: number) => new Date(2026, 9, 14, hour, 0);
    const appointments = [
      appointment("a1", "Paula Pendente", "confirmed", at(10)),
      appointment("a2", "Rita Realizada", "completed", at(8)),
      appointment("a3", "Felipe Futuro", "scheduled", at(17)),
    ];
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      const body = url.includes("/appointments?")
        ? appointments
        : url.includes("/professionals")
          ? [
              {
                id: "p1",
                fullName: "Dra. Ana Martins",
                color: "#2f7d6d",
                active: true,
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
    const card = (name: string) =>
      screen.getAllByRole("button", {
        name: new RegExp(`Detalhes de ${name}`),
      })[0]!;
    // O Mês mostra só os 2 primeiros eventos do dia (o futuro fica em "+1 evento").
    const check = (label: string, withFuture = true) => {
      expect(
        within(card("Paula Pendente")).getByText(label),
      ).toBeInTheDocument();
      expect(
        within(card("Rita Realizada")).queryByText(label),
      ).not.toBeInTheDocument();
      if (withFuture)
        expect(
          within(card("Felipe Futuro")).queryByText(label),
        ).not.toBeInTheDocument();
    };
    await screen.findAllByRole("button", { name: /Detalhes de Paula/ });
    check("A finalizar");
    fireEvent.click(screen.getByRole("button", { name: "Semana" }));
    await screen.findAllByRole("button", { name: /Detalhes de Paula/ });
    check("A finalizar");
    fireEvent.click(screen.getByRole("button", { name: "Mês" }));
    await screen.findAllByRole("button", { name: /Detalhes de Paula/ });
    check("A finalizar", false);
    expect(card("Paula Pendente")).toHaveAccessibleName(
      /pendente de finalização/,
    );
    fireEvent.click(screen.getByRole("button", { name: "Dia" }));
    await screen.findAllByRole("button", { name: /Detalhes de Paula/ });
    fireEvent.click(screen.getByRole("button", { name: "Lista" }));
    await screen.findAllByRole("button", { name: /Detalhes de Paula/ });
    check("Pendente de finalização");
  });
});
