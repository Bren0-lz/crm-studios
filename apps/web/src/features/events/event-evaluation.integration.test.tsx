import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import {
  buildEventIndicators,
  type CommercialEventDetail,
  type EventParticipant,
  type PermissionKey,
} from "@crm/contracts";
import App from "../../App";
import {
  storedUser,
  withPermissions,
} from "../../test-support/legacy-fixtures";
import "../../test-support/legacy-setup";

const eventId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const professionalId = "33333333-3333-4333-8333-333333333333";
const roomId = "55555555-5555-4555-8555-555555555555";
const serviceId = "77777777-7777-4777-8777-777777777777";
/** 05/11 às 10:00 em Manaus (UTC-4), o horário que o servidor devolve no participante. */
const evaluationAt = "2039-11-05T14:00:00.000Z";

const base = {
  clinicId: "clinic",
  phone: "11987654321",
  email: "",
  source: "Evento: Aulão de Pilates",
  interest: "Evento",
  stage: "new",
  tags: [],
  openTasks: 0,
  overdueTasks: 0,
  eventId,
  createdAt: "2039-06-10T13:00:00.000Z",
  updatedAt: "2039-06-10T13:00:00.000Z",
} satisfies Partial<EventParticipant>;
const ana: EventParticipant = {
  ...base,
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  fullName: "Ana Participante",
};
const carla: EventParticipant = {
  ...base,
  id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  fullName: "Carla Cliente",
  phone: "11911112222",
  stage: "won",
  convertedPatientId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
};

function detail(participants: EventParticipant[]): CommercialEventDetail {
  return {
    id: eventId,
    clinicId: "clinic",
    name: "Aulão de Pilates",
    startsAt: "2039-06-10T13:00:00.000Z",
    participantCount: participants.length,
    createdAt: "2039-01-01T00:00:00Z",
    updatedAt: "2039-01-01T00:00:00Z",
    participants,
    indicators: buildEventIndicators(participants),
  };
}

function setup(permissions?: PermissionKey[]) {
  localStorage.setItem("crm.auth.token", "test-token");
  localStorage.setItem(
    "crm.auth.user",
    permissions
      ? JSON.stringify(
          withPermissions({
            id: "22222222-2222-4222-8222-222222222222",
            fullName: "Consulta",
            email: "viewer@example.com",
            role: "user",
            permissions,
          }),
        )
      : storedUser({
          id: "22222222-2222-4222-8222-222222222222",
          fullName: "Aryana",
          email: "admin@example.com",
          role: "owner",
        }),
  );
  let rows = [{ ...ana }, { ...carla }];
  const writes: { url: string; body: Record<string, unknown> }[] = [];
  vi.mocked(fetch).mockImplementation(async (input, init) => {
    const url = String(input);
    const json = (body: unknown, status = 200) =>
      ({ ok: status < 400, status, json: async () => body }) as Response;
    const appointmentMatch = /\/leads\/([^/]+)\/appointments$/.exec(url);
    if (init?.method === "POST" && appointmentMatch) {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      writes.push({ url, body });
      rows = rows.map((row) =>
        row.id === appointmentMatch[1] ? { ...row, evaluationAt } : row,
      );
      return json(
        {
          id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
          leadId: appointmentMatch[1],
          leadName: ana.fullName,
          patientName: ana.fullName,
          ...body,
          endsAt: body.startsAt,
          status: "scheduled",
          serviceName: "Pilates",
          professionalName: "Dra. Ana Martins",
          roomName: "Sala Movimento",
          professionalColor: "#5c6f68",
        },
        201,
      );
    }
    if (url.endsWith(`/events/${eventId}`)) return json(detail(rows));
    if (url.includes("branding"))
      return json({ name: "Estúdio", timezone: "America/Manaus" });
    if (url.includes("/notifications")) return json({ date: "2039-06-10" });
    if (url.includes("/professionals"))
      return json([
        { id: professionalId, fullName: "Dra. Ana Martins", color: "#5c6f68" },
      ]);
    if (url.includes("/rooms"))
      return json([{ id: roomId, name: "Sala Movimento" }]);
    if (url.includes("/services"))
      return json([{ id: serviceId, name: "Pilates" }]);
    return json([]);
  });
  render(
    <MemoryRouter initialEntries={[`/eventos/${eventId}`]}>
      <App />
    </MemoryRouter>,
  );
  return writes;
}

const item = (name: string) =>
  within(screen.getByRole("list", { name: "Lista de participantes" }))
    .getByRole("heading", { name })
    .closest("li") as HTMLElement;

describe("event participant evaluation", () => {
  it("books the evaluation from the event and keeps the participant listed with the badge", async () => {
    const writes = setup();
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Marcar avaliação para Ana Participante",
      }),
    );
    // Participante convertido já tem cadastro: a avaliação sai pela agenda do cliente.
    expect(
      screen.queryByRole("button", {
        name: "Marcar avaliação para Carla Cliente",
      }),
    ).not.toBeInTheDocument();
    const dialog = await screen.findByRole("dialog", {
      name: "Agendar experimental",
    });
    expect(await within(dialog).findByLabelText("Serviço")).toHaveValue(
      serviceId,
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Data" }));
    const chosenDate = dialog.querySelector<HTMLButtonElement>(
      '[data-date][tabindex="0"]',
    )!.dataset.date!;
    fireEvent.click(
      dialog.querySelector<HTMLButtonElement>('[data-date][tabindex="0"]')!,
    );
    fireEvent.change(within(dialog).getByLabelText("Horário"), {
      target: { value: "10:00" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Confirmar agendamento" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Agendar experimental" }),
      ).not.toBeInTheDocument(),
    );
    expect(writes).toEqual([
      {
        url: expect.stringMatching(`/leads/${ana.id}/appointments$`),
        body: {
          professionalId,
          roomId,
          serviceId,
          startsAt: new Date(`${chosenDate}T10:00`).toISOString(),
          notes: "",
          visitType: "trial",
        },
      },
    ]);
    expect(await screen.findByText("Avaliação marcada.")).toBeVisible();
    expect(
      await within(item("Ana Participante")).findByText(
        "Avaliação em 05 de nov. às 10:00",
      ),
    ).toBeVisible();
    expect(
      within(item("Ana Participante")).getByText("Avaliação", {
        selector: ".status-pill",
      }),
    ).toBeVisible();
    expect(
      within(screen.getByLabelText("Indicadores"))
        .getByText("Avaliações marcadas")
        .closest("article"),
    ).toHaveTextContent("1");
    expect(
      within(item("Carla Cliente")).queryByText(/^Avaliação em/),
    ).not.toBeInTheDocument();
  });

  it("hides the evaluation booking without crm.appointments_create", async () => {
    setup(["events.view", "crm.view", "crm.create"]);
    expect(await screen.findByText("Ana Participante")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /^Marcar avaliação/ }),
    ).not.toBeInTheDocument();
  });
});
