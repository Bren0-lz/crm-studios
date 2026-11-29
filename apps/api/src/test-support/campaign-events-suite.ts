import { eventInputSchema, eventLeadInputSchema } from "@crm/contracts";
import { expect } from "vitest";
import type { ClinicRepository } from "../repository.js";

const clinicId = "11111111-1111-4111-8111-111111111111";
const actor = "22222222-2222-4222-8222-222222222222";

/**
 * Público "Participantes de eventos" (EV7), igual em memória e no MySQL: o participante volta
 * na lista de leads com o `eventId` e a campanha automática guarda os eventos escolhidos no
 * filtro de leads.
 */
export async function verifyCampaignEventRepository(
  repository: ClinicRepository,
) {
  const event = await repository.createEvent(
    clinicId,
    actor,
    eventInputSchema.parse({
      name: "Aulão suíte",
      startsAt: "2039-06-01T12:00:00.000Z",
    }),
  );
  const participant = await repository.createLead(
    clinicId,
    eventLeadInputSchema.parse({
      eventId: event.id,
      fullName: "Ana Participante",
      phone: "11977770001",
    }),
  );
  const leads = await repository.listLeads(clinicId);
  expect(leads.find((lead) => lead.id === participant.id)).toMatchObject({
    eventId: event.id,
  });
  expect(
    (await repository.listEvents(clinicId)).find(
      (item) => item.id === event.id,
    ),
  ).toMatchObject({ name: "Aulão suíte", participantCount: 1 });

  const automatic = await repository.createAutoCampaign(clinicId, actor, {
    name: "Boas-vindas do evento",
    trigger: "lead_new",
    active: true,
    steps: [{ offset: 0, message: "Oi, {{nome}}" }],
    leadFilter: { eventIds: [event.id] },
  });
  expect(automatic.leadFilter).toMatchObject({ eventIds: [event.id] });
  const stored = (await repository.listAutoCampaigns(clinicId)).find(
    (item) => item.id === automatic.id,
  );
  expect(stored?.leadFilter).toMatchObject({ eventIds: [event.id] });
}
