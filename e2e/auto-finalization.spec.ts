import type { APIRequestContext } from "@playwright/test";
import {
  test,
  expect,
  login,
  seedPatient,
  seedPatientPlan,
  clinicToday,
} from "./fixtures.js";

async function seedPastAppointment(api: APIRequestContext, name: string) {
  const patient = await seedPatient(api, name);
  const services = await (await api.get("/services")).json();
  const professionals = await (await api.get("/professionals")).json();
  const rooms = await (await api.get("/rooms")).json();
  // Ontem, no fuso da clínica: o atendimento já terminou a qualquer hora do dia.
  const [year, month, day] = clinicToday().split("-").map(Number);
  const yesterday = new Date(Date.UTC(year!, month! - 1, day! - 1))
    .toISOString()
    .slice(0, 10);
  const plan = await seedPatientPlan(api, patient.id, services[0].id);
  const created = await api.post("/appointments", {
    data: {
      patientId: patient.id,
      planId: plan.id,
      serviceId: services[0].id,
      professionalId: professionals[0].id,
      roomId: rooms[0].id,
      startsAt: `${yesterday}T10:00:00-03:00`,
      notes: "Observação original",
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  return { patient, appointment: await created.json() };
}

test("auto finalization completes past appointments and lists them by period", async ({
  page,
  api,
}) => {
  const { patient } = await seedPastAppointment(
    api,
    "Cliente Finalização Automática",
  );

  await login(page);
  await page.goto("/configuracoes?secao=finalizacao");
  const panel = page.getByRole("tabpanel", { name: "Finalização automática" });
  await panel
    .getByLabel("Finalizar atendimentos automaticamente", { exact: true })
    .check();
  await panel.getByLabel("Tempo de espera após o término").fill("15");
  await panel.getByLabel("Unidade").selectOption("minutes");
  await panel
    .getByRole("button", { name: "Salvar finalização automática" })
    .click();
  await expect(panel.getByText("Finalização automática ligada.")).toBeVisible();

  await panel
    .getByRole("link", { name: "Ver atendimentos concluídos" })
    .click();
  await expect(page).toHaveURL(/\/agenda\/concluidos$/);
  // Padrão: últimos 7 dias, que incluem ontem.
  const row = page.locator("li", { hasText: patient.fullName });
  await expect(
    row.getByText("Finalização automática", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByLabel("Resumo do período").getByRole("article").first(),
  ).toContainText("Concluídos");
  // Sem rolagem horizontal da página, também no celular.
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);

  await page.goto("/agenda");
  if (page.viewportSize()!.width <= 700) {
    // No celular (RV4) "Concluídos" fica no menu "Mais" do cabeçalho.
    await page.getByRole("button", { name: "Mais", exact: true }).click();
    await page.getByRole("menuitem", { name: "Concluídos" }).click();
    await expect(page).toHaveURL(/\/agenda\/concluidos$/);
  } else {
    await expect(
      page.getByRole("link", { name: "Concluídos" }),
    ).toHaveAttribute("href", "/agenda/concluidos");
  }
});

for (const duringEdit of [false, true]) {
  test(`refreshes the Agenda when the appointment is finalized ${duringEdit ? "during" : "before"} editing`, async ({
    page,
    api,
  }) => {
    const { patient, appointment } = await seedPastAppointment(
      api,
      "Cliente Edição após Finalização",
    );
    await login(page);
    await page.goto("/agenda");
    await page.getByRole("button", { name: "Dia anterior" }).click();
    const card = page.getByRole("button", {
      name: `Detalhes de ${patient.fullName}`,
    });
    await card.click();
    const details = page.getByRole("dialog", {
      name: "Detalhes do atendimento",
    });
    const edit = details.getByRole("button", { name: "Editar", exact: true });
    const editor = page.locator('[role="dialog"]').filter({
      has: page.getByRole("heading", {
        name: "Editar atendimento",
        exact: true,
      }),
    });
    await expect(details.getByText("Agendado", { exact: true })).toBeVisible();

    if (duringEdit) {
      await edit.click();
      await editor
        .getByRole("textbox", { name: "Observação", exact: true })
        .fill("Alteração não salva");
    }
    const enabled = await api.put("/admin/auto-finalization", {
      data: { enabled: true, delayMinutes: 15 },
    });
    expect(enabled.ok(), await enabled.text()).toBe(true);

    if (duringEdit) {
      const update = page.waitForResponse(
        (response) =>
          response.request().method() === "PATCH" &&
          response.url().endsWith(`/appointments/${appointment.id}`),
      );
      await editor.getByRole("button", { name: "Salvar alterações" }).click();
      const response = await update;
      expect(response.status()).toBe(409);
      expect(await response.json()).toMatchObject({
        code: "APPOINTMENT_UPDATE_FORBIDDEN",
      });
    } else {
      await edit.click();
    }

    await expect(
      details.getByText("Finalizado", { exact: true }),
    ).toBeVisible();
    await expect(details.getByRole("alert")).toContainText(
      "O atendimento foi finalizado automaticamente.",
    );
    await expect(
      details.getByText("Observação original", { exact: true }),
    ).toBeVisible();
    await expect(edit).toHaveCount(0);
    await expect(editor).toHaveCount(0);
    await details.getByRole("button", { name: "Fechar", exact: true }).click();
    await card.click();
    await expect(
      details.getByText("Finalizado", { exact: true }),
    ).toBeVisible();
    await expect(edit).toHaveCount(0);
  });
}
