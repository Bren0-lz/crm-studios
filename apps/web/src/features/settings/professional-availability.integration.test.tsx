import type { AdminUser, ProfessionalAvailability } from "@crm/contracts";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "../../test-support/http";
import { UserFormModal } from "./UserFormModal";

const professionalId = "33333333-3333-4333-8333-333333333333";
const professional = {
  id: professionalId,
  clinicId: "11111111-1111-4111-8111-111111111111",
  fullName: "Dra. Ana Martins",
  crefito: "CREFITO-3 123456-F",
  specialty: "Fisioterapia",
  color: "#5c6f68",
  active: true,
};
const user = {
  id: "44444444-4444-4444-8444-444444444444",
  fullName: "Ana Martins",
  email: "ana@teste.local",
  role: "user",
  modules: [],
  editModules: [],
  permissions: [],
  active: true,
  professionalId,
  professionalName: professional.fullName,
  professional,
} as unknown as AdminUser;

const availabilityUrl = `/professionals/${professionalId}/availability`;

/** Respostas por rota; a do expediente pode ser trocada em cada teste. */
function mockApi(
  availability: () => Promise<Response> | Response = () =>
    jsonResponse({ professionalId, intervals: [] }),
) {
  vi.mocked(fetch).mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith(availabilityUrl) && init?.method === "PUT")
      return jsonResponse({
        professionalId,
        ...(JSON.parse(String(init.body)) as object),
      } satisfies Partial<ProfessionalAvailability>);
    if (url.endsWith(availabilityUrl)) return availability();
    if (url.endsWith("/professionals")) return jsonResponse([professional]);
    if (url.endsWith("/admin/branches")) return jsonResponse([]);
    return jsonResponse({});
  });
}

const putCalls = () =>
  vi
    .mocked(fetch)
    .mock.calls.filter(
      ([url, init]) =>
        String(url).endsWith(availabilityUrl) && init?.method === "PUT",
    );

async function openAvailability(target: AdminUser | null = user) {
  render(
    <UserFormModal
      user={target}
      users={target ? [target] : []}
      onClose={vi.fn()}
      onSaved={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Editar expediente" }));
  return screen.findByRole("dialog", {
    name: "Expediente de Dra. Ana Martins",
  });
}

describe("Expediente do profissional", () => {
  beforeEach(() => {
    localStorage.setItem("crm.auth.token", "test-token");
    vi.stubGlobal("fetch", vi.fn());
  });

  it("sem expediente mostra o vazio e salva os intervalos de cada dia", async () => {
    mockApi();
    const dialog = await openAvailability();
    expect(
      await within(dialog).findByText("Sem expediente cadastrado"),
    ).toBeInTheDocument();
    const monday = within(dialog).getByRole("group", { name: "Segunda" });
    expect(within(monday).getByText("Não atende")).toBeInTheDocument();

    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Adicionar intervalo em Segunda",
      }),
    );
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Adicionar intervalo em Segunda",
      }),
    );
    expect(
      within(dialog).getByLabelText("Segunda: início do 1º intervalo"),
    ).toHaveValue("08:00");
    expect(
      within(dialog).getByLabelText("Segunda: início do 2º intervalo"),
    ).toHaveValue("12:00");
    fireEvent.change(
      within(dialog).getByLabelText("Segunda: início do 2º intervalo"),
      { target: { value: "14:00" } },
    );
    fireEvent.change(
      within(dialog).getByLabelText("Segunda: fim do 2º intervalo"),
      { target: { value: "18:00" } },
    );
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Adicionar intervalo em Quarta",
      }),
    );
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Remover o 1º intervalo de Quarta",
      }),
    );

    await act(async () => {
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Salvar expediente" }),
      );
    });
    await waitFor(() => expect(putCalls()).toHaveLength(1));
    expect(JSON.parse(String(putCalls()[0]![1]!.body))).toEqual({
      intervals: [
        { weekday: 1, start: "08:00", end: "12:00" },
        { weekday: 1, start: "14:00", end: "18:00" },
      ],
    });
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", {
          name: "Expediente de Dra. Ana Martins",
        }),
      ).not.toBeInTheDocument(),
    );
  });

  it("mostra o expediente gravado e recusa sobreposição sem chamar a API", async () => {
    mockApi(() =>
      jsonResponse({
        professionalId,
        intervals: [{ weekday: 2, start: "08:00", end: "12:00" }],
      }),
    );
    const dialog = await openAvailability();
    expect(
      await within(dialog).findByLabelText("Terça: início do 1º intervalo"),
    ).toHaveValue("08:00");
    expect(
      within(dialog).queryByText("Sem expediente cadastrado"),
    ).not.toBeInTheDocument();
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Adicionar intervalo em Terça",
      }),
    );
    fireEvent.change(
      within(dialog).getByLabelText("Terça: início do 2º intervalo"),
      { target: { value: "11:00" } },
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Salvar expediente" }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Terça: os intervalos se sobrepõem.",
    );
    fireEvent.change(
      within(dialog).getByLabelText("Terça: início do 2º intervalo"),
      { target: { value: "16:00" } },
    );
    fireEvent.change(
      within(dialog).getByLabelText("Terça: fim do 2º intervalo"),
      { target: { value: "15:00" } },
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Salvar expediente" }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Terça: o fim precisa ser depois do início.",
    );
    expect(putCalls()).toHaveLength(0);
  });

  it("trava o modal durante o salvamento e mostra o erro do servidor", async () => {
    let answer!: (response: Response) => void;
    mockApi();
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith(availabilityUrl) && init?.method === "PUT")
        return new Promise<Response>((resolve) => {
          answer = resolve;
        });
      if (url.endsWith(availabilityUrl))
        return jsonResponse({ professionalId, intervals: [] });
      if (url.endsWith("/professionals")) return jsonResponse([professional]);
      return jsonResponse([]);
    });
    const dialog = await openAvailability();
    fireEvent.click(
      await within(dialog).findByRole("button", {
        name: "Adicionar intervalo em Sexta",
      }),
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Salvar expediente" }),
    );
    expect(
      await within(dialog).findByRole("button", { name: "Salvando…" }),
    ).toBeDisabled();
    expect(
      within(dialog).getByRole("button", { name: "Fechar" }),
    ).toBeDisabled();
    expect(
      within(dialog).getByRole("button", { name: "Cancelar" }),
    ).toBeDisabled();
    await act(async () =>
      answer(
        jsonResponse(
          { code: "VALIDATION_ERROR", message: "Expediente inválido." },
          400,
        ),
      ),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Expediente inválido.",
    );
  });

  it("mostra o erro de carregamento e tenta de novo", async () => {
    let fail = true;
    mockApi(() =>
      fail
        ? jsonResponse({ code: "X", message: "Falha na rede." }, 500)
        : jsonResponse({ professionalId, intervals: [] }),
    );
    const dialog = await openAvailability();
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Falha na rede.",
    );
    fail = false;
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Tentar novamente" }),
    );
    expect(
      await within(dialog).findByText("Sem expediente cadastrado"),
    ).toBeInTheDocument();
  });

  it("usuário sem profissional salvo não edita o expediente ainda", () => {
    mockApi();
    render(
      <UserFormModal
        user={null}
        users={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    expect(
      screen.queryByRole("group", { name: "Expediente" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Realiza atendimentos"));
    expect(
      screen.getByText(
        "Salve o usuário com o profissional da agenda para cadastrar o expediente.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Editar expediente" }),
    ).not.toBeInTheDocument();
  });
});
