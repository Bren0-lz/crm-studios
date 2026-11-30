import type {
  AutoCampaign,
  AutoCampaignQueue,
  CampaignFilterOptions,
  CommercialEvent,
  Lead,
  MessageTemplate,
  WhatsappCampaignDetail,
  WhatsappCampaignPreview,
} from "@crm/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../app.js";
import { MemoryClinicRepository } from "../../memory-repository.js";
import { verifyCampaignEventRepository } from "../../test-support/campaign-events-suite.js";
import { nextTestCpf } from "../../test-support/cpf.js";

const clinicId = "11111111-1111-4111-8111-111111111111",
  actorId = "22222222-2222-4222-8222-222222222222";
const apps: Awaited<ReturnType<typeof buildApp>>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  vi.useRealTimers();
});

async function setup() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2039-06-10T18:00:00Z"));
  const repository = new MemoryClinicRepository();
  const app = await buildApp({ repository, logger: false });
  apps.push(app);
  const headers = {
    authorization: `Bearer ${app.jwt.sign({ sub: actorId, clinicId, role: "admin" })}`,
  };
  async function createEvent(name: string) {
    const response = await app.inject({
      method: "POST",
      url: "/events",
      headers,
      payload: { name, startsAt: "2039-06-01T12:00:00.000Z" },
    });
    expect(response.statusCode).toBe(201);
    return response.json<CommercialEvent>();
  }
  async function addParticipant(
    event: CommercialEvent,
    fullName: string,
    phone: string,
  ) {
    const response = await app.inject({
      method: "POST",
      url: "/leads",
      headers,
      payload: { eventId: event.id, fullName, phone },
    });
    expect(response.statusCode).toBe(201);
    return response.json<Lead>();
  }
  const template = (
    await app.inject({
      method: "POST",
      url: "/communications/templates",
      headers,
      payload: { title: "Convite", body: "Olá, {{nome}}!", images: [] },
    })
  ).json<MessageTemplate>();
  const preview = (audience: object, requestHeaders = headers) =>
    app.inject({
      method: "POST",
      url: "/communications/campaigns/preview",
      headers: requestHeaders,
      payload: { templateId: template.id, audience },
    });
  async function restrictedUser(permissions: string[]) {
    const user = await repository.createAdminUser(
      clinicId,
      actorId,
      {
        fullName: "Recepção",
        email: `recepcao.${permissions.join(".")}@example.com`,
        password: "Password123",
        role: "user",
        permissions: permissions as never,
      },
      "unused-hash",
    );
    return {
      authorization: `Bearer ${app.jwt.sign({ sub: user.id, clinicId, role: "user" })}`,
    };
  }
  return {
    app,
    headers,
    template,
    createEvent,
    addParticipant,
    preview,
    restrictedUser,
  };
}

describe("participantes de eventos nas campanhas (EV7)", () => {
  it("manual: só os participantes dos eventos escolhidos, sem repetir o WhatsApp", async () => {
    const { app, headers, template, createEvent, addParticipant, preview } =
      await setup();
    const aulao = await createEvent("Aulão na praça");
    const feira = await createEvent("Feira de saúde");
    const outro = await createEvent("Palestra");
    const ana = await addParticipant(aulao, "Ana Aulão", "11977770001");
    const bia = await addParticipant(feira, "Bia Feira", "11977770002");
    // Mesma pessoa nos dois eventos: recebe uma vez só.
    const anaFeira = await addParticipant(feira, "Ana Feira", "11977770001");
    await addParticipant(outro, "Caio Palestra", "11977770003");
    const semWhats = await addParticipant(aulao, "Duda Sem Contato", "");
    // Lead do funil, fora de evento, não entra.
    await app.inject({
      method: "POST",
      url: "/leads",
      headers,
      payload: {
        fullName: "Lia Funil",
        phone: "11977770009",
        source: "Instagram",
        interest: "Pilates",
      },
    });

    const missing = await preview({
      mode: "segment",
      audience: "event_participants",
      segment: {},
    });
    expect(missing.statusCode).toBe(400);
    expect(missing.body).toContain("Escolha pelo menos um evento.");

    const response = await preview({
      mode: "segment",
      audience: "event_participants",
      leadFilter: { eventIds: [aulao.id, feira.id] },
      segment: {},
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<WhatsappCampaignPreview>();
    expect(body.included.map((item) => item.leadId).sort()).toEqual(
      [ana.id, bia.id].sort(),
    );
    expect(body.included.every((item) => !item.patientId)).toBe(true);
    expect(body.leads).toBe(2);
    expect(body.matched).toBe(4);
    expect(body.skipped).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          leadId: semWhats.id,
          reason: "no_destination",
        }),
        expect.objectContaining({
          leadId: anaFeira.id,
          reason: "duplicate_contact",
        }),
      ]),
    );

    const created = await app.inject({
      method: "POST",
      url: "/communications/campaigns",
      headers,
      payload: {
        templateId: template.id,
        name: "Lista do aulão",
        audience: {
          mode: "segment",
          audience: "event_participants",
          leadFilter: { eventIds: [aulao.id] },
          segment: {},
        },
      },
    });
    expect(created.statusCode).toBe(201);
    const campaign = created.json<WhatsappCampaignDetail>();
    expect(campaign.recipients).toEqual([
      expect.objectContaining({
        leadId: ana.id,
        status: "pending",
        message: "Olá, Ana!",
      }),
    ]);
  });

  it("manual: participante que virou cliente só entra com a etapa de ganhos, uma vez", async () => {
    const { app, headers, createEvent, addParticipant, preview } =
      await setup();
    const aulao = await createEvent("Aulão de Pilates");
    const ana = await addParticipant(aulao, "Ana Aulão", "11977770001");
    const bia = await addParticipant(aulao, "Bia Cliente", "11977770002");
    const converted = await app.inject({
      method: "POST",
      url: `/leads/${bia.id}/convert`,
      headers,
      payload: {
        cpf: nextTestCpf(),
        whatsapp: "11977770002",
        emergencyContactName: "Joana Mãe",
        emergencyContactPhone: "11988887777",
        emergencyContactWhatsapp: "11988887777",
      },
    });
    expect(converted.statusCode).toBe(200);

    const open = (
      await preview({
        mode: "segment",
        audience: "event_participants",
        leadFilter: { eventIds: [aulao.id] },
        segment: {},
      })
    ).json<WhatsappCampaignPreview>();
    expect(open.included.map((item) => item.leadId)).toEqual([ana.id]);

    const withWon = (
      await preview({
        mode: "segment",
        audience: "event_participants",
        leadFilter: { eventIds: [aulao.id], stages: ["new_contact", "won"] },
        segment: {},
      })
    ).json<WhatsappCampaignPreview>();
    expect(withWon.included.map((item) => item.leadId).sort()).toEqual(
      [ana.id, bia.id].sort(),
    );
    expect(withWon.recipients).toBe(2);
  });

  it("exige acesso aos eventos e lista os eventos nas opções do filtro", async () => {
    const { app, headers, createEvent, preview, restrictedUser } =
      await setup();
    const aulao = await createEvent("Aulão na praça");
    const options = (
      await app.inject({
        url: "/communications/campaigns/filter-options",
        headers,
      })
    ).json<CampaignFilterOptions>();
    expect(options.leads?.events).toEqual([
      expect.objectContaining({
        id: aulao.id,
        name: "Aulão na praça",
        participantCount: 0,
      }),
    ]);

    const crmOnly = await restrictedUser([
      "communications.view",
      "communications.campaigns",
      "crm.view",
    ]);
    const crmOptions = (
      await app.inject({
        url: "/communications/campaigns/filter-options",
        headers: crmOnly,
      })
    ).json<CampaignFilterOptions>();
    expect(crmOptions.leads).toBeDefined();
    expect(crmOptions.leads?.events).toBeUndefined();
    const denied = await preview(
      {
        mode: "segment",
        audience: "event_participants",
        leadFilter: { eventIds: [aulao.id] },
        segment: {},
      },
      crmOnly,
    );
    expect(denied.statusCode).toBe(403);
  });

  it("automática: gatilho de lead com eventos alcança só os participantes, sem repetir", async () => {
    const { app, headers, createEvent, addParticipant, restrictedUser } =
      await setup();
    const aulao = await createEvent("Aulão na praça");
    const feira = await createEvent("Feira de saúde");
    const ana = await addParticipant(aulao, "Ana Aulão", "11977770001");
    const anaFeira = await addParticipant(feira, "Ana Feira", "11977770001");
    await app.inject({
      method: "POST",
      url: "/leads",
      headers,
      payload: {
        fullName: "Lia Funil",
        phone: "11977770009",
        source: "Instagram",
        interest: "Pilates",
      },
    });
    const payload = {
      name: "Boas-vindas do evento",
      trigger: "lead_new",
      steps: [{ offset: 0, message: "Oi, {{nome}}! Obrigada por vir." }],
      leadFilter: { eventIds: [aulao.id, feira.id] },
    };
    const crmOnly = await restrictedUser([
      "communications.view",
      "communications.campaigns",
      "crm.view",
    ]);
    const denied = await app.inject({
      method: "POST",
      url: "/communications/auto-campaigns",
      headers: crmOnly,
      payload,
    });
    expect(denied.statusCode).toBe(403);

    const created = await app.inject({
      method: "POST",
      url: "/communications/auto-campaigns",
      headers,
      payload,
    });
    expect(created.statusCode).toBe(201);
    expect(created.json<AutoCampaign>().leadFilter).toMatchObject({
      eventIds: [aulao.id, feira.id],
    });

    const queue = (
      await app.inject({ url: "/communications/auto-campaigns/queue", headers })
    ).json<AutoCampaignQueue>();
    const items = queue.items.filter(
      (item) => item.campaignId === created.json<AutoCampaign>().id,
    );
    expect(items.map((item) => item.leadId).sort()).toEqual(
      [ana.id, anaFeira.id].sort(),
    );
    const pending = items.filter((item) => item.status === "pending");
    expect(pending).toHaveLength(1);
    expect(items.find((item) => item.status === "skipped")).toMatchObject({
      blockedReason: "duplicate_contact",
    });
  });
});

describe("participantes de eventos no repositório em memória", () => {
  it("guarda o filtro de eventos e liga o lead ao evento", async () => {
    await verifyCampaignEventRepository(new MemoryClinicRepository());
  });
});
