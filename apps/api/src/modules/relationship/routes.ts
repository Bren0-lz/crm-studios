import {
  birthdayMonthSchema,
  contactActivityInputSchema,
  contactSuggestionFilterSchema,
  contactSuggestionPageQuerySchema,
  countContactSuggestions,
  pageContactSuggestions,
  managementReportFilterSchema,
  relationshipSettingsSchema,
  saoPauloToday,
  satisfactionFilterSchema,
  satisfactionSurveyInputSchema,
  summarizeSatisfaction,
  type SatisfactionReport,
} from "@crm/contracts";
import { z } from "zod";
import type { RouteContext } from "../../infrastructure/route-context.js";
import {
  birthdayMonthPeriod,
  toUpcomingBirthdays,
  upcomingBirthdayPeriod,
} from "./contact-suggestions.js";

export function registerRelationshipRoutes(context: RouteContext) {
  const { app, authenticate, repository, requestAccess } = context;

  app.get(
    "/relationship/settings",
    { preHandler: authenticate },
    async (request) =>
      repository.getRelationshipSettings(request.user.clinicId),
  );

  app.put(
    "/relationship/settings",
    { preHandler: authenticate },
    async (request) =>
      repository.updateRelationshipSettings(
        request.user.clinicId,
        relationshipSettingsSchema.parse(request.body),
      ),
  );

  app.get(
    "/relationship/suggestions",
    { preHandler: authenticate },
    async (request) =>
      repository.listContactSuggestions(
        request.user.clinicId,
        requestAccess.get(request)?.modules ?? [],
      ),
  );

  // Contatos sugeridos paginados por cliente (PG9), com o motivo e o cliente filtrados aqui.
  // As sugestões ainda são calculadas na aplicação (o cálculo no SQL fica para a PA3).
  app.get(
    "/relationship/suggestions/page",
    { preHandler: authenticate },
    async (request) => {
      const query = contactSuggestionPageQuerySchema.parse(request.query);
      return pageContactSuggestions(
        await repository.listContactSuggestions(
          request.user.clinicId,
          requestAccess.get(request)?.modules ?? [],
        ),
        query,
      );
    },
  );

  // Chips de "Situação": clientes com sugestão e quantas há de cada motivo.
  app.get(
    "/relationship/suggestions/counts",
    { preHandler: authenticate },
    async (request) => {
      const filter = contactSuggestionFilterSchema.parse(request.query);
      return countContactSuggestions(
        await repository.listContactSuggestions(
          request.user.clinicId,
          requestAccess.get(request)?.modules ?? [],
        ),
        filter,
      );
    },
  );

  app.get(
    "/relationship/birthdays",
    { preHandler: authenticate },
    async (request) => {
      const query = z
        .object({ month: birthdayMonthSchema.optional() })
        .parse(request.query);
      return repository.listBirthdays(
        request.user.clinicId,
        birthdayMonthPeriod(query.month ?? saoPauloToday().slice(0, 7)),
      );
    },
  );

  app.get(
    "/relationship/birthdays/upcoming",
    { preHandler: authenticate },
    async (request) => {
      const { clinicId } = request.user;
      const today = saoPauloToday();
      const settings = await repository.getRelationshipSettings(clinicId);
      return toUpcomingBirthdays(
        await repository.listBirthdays(
          clinicId,
          upcomingBirthdayPeriod(settings, today),
        ),
        today,
      );
    },
  );

  app.get(
    "/relationship/activities",
    { preHandler: authenticate },
    async (request) => {
      const query = z
        .object({ patientId: z.uuid().optional() })
        .parse(request.query);
      return repository.listContactActivities(
        request.user.clinicId,
        query.patientId,
      );
    },
  );

  app.post(
    "/relationship/activities",
    { preHandler: authenticate },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await repository.createContactActivity(
            request.user.clinicId,
            request.user.sub,
            contactActivityInputSchema.parse(request.body),
          ),
        ),
  );

  app.post(
    "/satisfaction",
    { preHandler: authenticate },
    async (request, reply) => {
      const input = satisfactionSurveyInputSchema.parse(request.body);
      if (input.campaignRecipientId)
        context.assertPermissions(request, "communications.campaigns");
      return reply
        .status(201)
        .send(
          await repository.createSatisfactionSurvey(
            request.user.clinicId,
            request.user.sub,
            input,
          ),
        );
    },
  );

  app.get(
    "/satisfaction",
    { preHandler: authenticate },
    async (request): Promise<SatisfactionReport> => {
      const query = satisfactionFilterSchema.parse(request.query);
      // Padrão: `to` = hoje (data da clínica); `from` = dia 1º do mês de `to`.
      const to = query.to ?? saoPauloToday();
      const period = managementReportFilterSchema.parse({
        from: query.from ?? `${to.slice(0, 7)}-01`,
        to,
      });
      const surveys = await repository.listSatisfactionSurveys(
        request.user.clinicId,
        period,
      );
      return {
        from: period.from,
        to: period.to,
        surveys,
        summary: summarizeSatisfaction(surveys),
      };
    },
  );
}
