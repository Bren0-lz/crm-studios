import { afterEach, describe, expect, it } from "vitest";
import type { CommercialEvent, EventImportAnalysis } from "@crm/contracts";
import { buildApp } from "../../app.js";
import { MemoryClinicRepository } from "../../memory-repository.js";
import { nextTestCpf } from "../../test-support/cpf.js";
import { testPatientContact } from "../../test-support/patient-contact.js";

const clinicId = "11111111-1111-4111-8111-111111111111";
const actorId = "22222222-2222-4222-8222-222222222222";
const apps: Awaited<ReturnType<typeof buildApp>>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

const csv = (text: string) => ({
  fileName: "participantes.csv",
  contentBase64: Buffer.from(text).toString("base64"),
});

describe("prévia de duplicados na importação de participantes (EV6)", () => {
  it("mostra antes de gravar quem já é cliente, quem já participa e quem repete o telefone no arquivo", async () => {
    const repository = new MemoryClinicRepository();
    const app = await buildApp({ repository, logger: false });
    apps.push(app);
    const headers = {
      authorization: `Bearer ${app.jwt.sign({ sub: actorId, clinicId, role: "admin" })}`,
    };
    const event = (
      await app.inject({
        method: "POST",
        url: "/events",
        headers,
        payload: { name: "Aulão", startsAt: "2026-11-08T12:00:00.000Z" },
      })
    ).json() as CommercialEvent;
    await repository.createPatient(clinicId, {
      fullName: "Bia Cliente",
      phone: "11988880001",
      cpf: nextTestCpf(),
      tags: [],
      ...testPatientContact,
    });
    await repository.createLead(clinicId, {
      eventId: event.id,
      fullName: "Caio Participante",
      phone: "11988880002",
      source: "Evento",
      interest: "Evento",
      tags: [],
    });
    const payload = csv(
      [
        "Nome;Telefone;E-mail;WhatsApp",
        "Ana Nova;11988880010;ana@example.com;11988880010",
        // Mesmo telefone de cliente, com DDI e pontuação.
        "Bia;+55 (11) 98888-0001;;",
        "Caio;11988880002;;",
        // Repete o telefone da linha 2.
        "Ana de novo;(11) 98888-0010;;",
        "Sem telefone;;;",
      ].join("\n"),
    );
    const preview = await app.inject({
      method: "POST",
      url: `/events/${event.id}/import/preview`,
      headers,
      payload,
    });
    expect(preview.statusCode, preview.body).toBe(200);
    const analysis = preview.json<EventImportAnalysis>();
    expect(analysis.mapping).toEqual([
      "fullName",
      "phone",
      "email",
      "whatsapp",
    ]);
    expect(analysis.rows[0]?.input).toMatchObject({
      fullName: "Ana Nova",
      phone: "11988880010",
      email: "ana@example.com",
      whatsapp: "11988880010",
    });
    expect(
      analysis.rows.map(({ line, plan, warnings }) => ({
        line,
        plan,
        warnings,
      })),
    ).toEqual([
      { line: 2, plan: "create" },
      {
        line: 3,
        plan: "link",
        warnings: ["Já é cliente: Bia Cliente. Entra ligado ao cadastro."],
      },
      {
        line: 4,
        plan: "skip",
        warnings: [
          "Já participa do evento: Caio Participante. Não será importada.",
        ],
      },
      {
        line: 5,
        plan: "skip",
        warnings: ["Repete a linha 2. Não será importada."],
      },
      { line: 6, plan: "create" },
    ]);
    // A prévia não grava nada; a gravação segue o que a prévia mostrou.
    expect((await repository.listLeads(clinicId)).length).toBe(1);
    const imported = await app.inject({
      method: "POST",
      url: `/events/${event.id}/import`,
      headers,
      payload,
    });
    expect(imported.json()).toEqual({
      created: 2,
      linked: 1,
      skipped: 2,
      errors: 0,
    });
  });
});
