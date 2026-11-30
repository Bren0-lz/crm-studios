import {
  clinicDateOf,
  DEFAULT_CLINIC_TIMEZONE,
} from "../finance/daily-cash.js";
import { assertAppointmentPlan } from "./required-plan.js";
import { publishAppointmentsCreated } from "../../infrastructure/domain-events.js";
import { registerAgendaNoteRoutes } from "./notes-routes.js";
import {
  agendaConflict,
  agendaConflictCheckInputSchema,
  appointmentCreateInputSchema,
  appointmentPricing,
  appointmentRescheduleInputSchema,
  appointmentStatusInputSchema,
  appointmentUpdateInputSchema,
  completedAppointmentsQuerySchema,
  holidayBatchInputSchema,
  holidayInputSchema,
  isAppointmentStarted,
  leadAppointmentInputSchema,
  professionalAvailabilityInputSchema,
  professionalInputSchema,
  recurringAppointmentCreateInputSchema,
  recurringOccurrenceStarts,
  pendingFinalizationPageQuerySchema,
  roomInputSchema,
  saoPauloToday,
  scheduleBlockInputSchema,
  serviceInputSchema,
  singlePlanSessionPrices,
  type ApiError,
  type Appointment,
  type Holiday,
  type HolidayBatchResult,
  type ClinicalAppointmentOption,
} from "@crm/contracts";
import { z } from "zod";
import type { RouteContext } from "../../infrastructure/route-context.js";
import { DomainError } from "../../repository.js";
import { reconcileChangedCommissions } from "../finance/commission-reconciliation.js";
import {
  loadAppointmentPromotionOffers,
  resolveAppointmentPromotion,
} from "../communications/campaign-promotions.js";
import { clinicToday } from "../communications/auto-campaigns.js";
import {
  agendaProfessionalScope,
  inProfessionalScope,
} from "./professional-scope.js";

export function registerAgendaRoutes(context: RouteContext) {
  registerAgendaNoteRoutes(context);
  const {
    app,
    authenticate,
    repository,
    assertNoHoliday,
    assertServiceAvailable,
    assertPermissions,
    autoFinalizer,
    events,
  } = context;
  const professionalScope = agendaProfessionalScope(context);

  async function refreshPastAppointments(
    clinicId: string,
    appointments: Appointment[],
  ) {
    if (!appointments.some((item) => Date.parse(item.endsAt) <= Date.now()))
      return appointments;
    await autoFinalizer.run(clinicId, { force: true });
    return Promise.all(
      appointments.map(async (item) =>
        Date.parse(item.endsAt) <= Date.now()
          ? ((await repository.findAppointment(clinicId, item.id)) ?? item)
          : item,
      ),
    );
  }

  /** Remarcar/sucessor mantém o serviço: o profissional e a sala novos precisam atendê-lo. */
  async function assertMovedServiceAvailable(
    clinicId: string,
    appointmentId: string,
    input: { professionalId: string; roomId: string },
  ) {
    if (!z.uuid().safeParse(appointmentId).success) return;
    const serviceId = await repository.findAppointmentServiceId(
      clinicId,
      appointmentId,
    );
    if (serviceId)
      await assertServiceAvailable(clinicId, [{ ...input, serviceId }]);
  }

  app.get("/holidays", { preHandler: authenticate }, async (request) => {
    const query = z
      .object({ from: z.iso.date().optional(), to: z.iso.date().optional() })
      .parse(request.query);
    return repository.listHolidays(request.user.clinicId, query.from, query.to);
  });

  app.post("/holidays", { preHandler: authenticate }, async (request, reply) =>
    reply
      .status(201)
      .send(
        await repository.createHoliday(
          request.user.clinicId,
          holidayInputSchema.parse(request.body),
        ),
      ),
  );

  app.post(
    "/holidays/batch",
    { preHandler: authenticate },
    async (request, reply) => {
      const clinicId = request.user.clinicId;
      const { holidays } = holidayBatchInputSchema.parse(request.body);
      const dates = holidays.map((item) => item.date).sort();
      const taken = new Set(
        (await repository.listHolidays(clinicId, dates[0], dates.at(-1))).map(
          (item) => item.date,
        ),
      );
      const created: Holiday[] = [];
      for (const holiday of holidays) {
        if (taken.has(holiday.date)) continue;
        try {
          created.push(await repository.createHoliday(clinicId, holiday));
        } catch (error) {
          // Outra pessoa cadastrou a mesma data enquanto o lote rodava.
          if (
            !(error instanceof DomainError) ||
            error.code !== "HOLIDAY_DUPLICATE"
          )
            throw error;
        }
      }
      return reply.status(201).send({
        created: created.sort((a, b) => a.date.localeCompare(b.date)),
        skipped: holidays.length - created.length,
      } satisfies HolidayBatchResult);
    },
  );

  app.delete(
    "/holidays/:id",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const deleted =
        z.uuid().safeParse(id).success &&
        (await repository.deleteHoliday(request.user.clinicId, id));
      if (!deleted)
        return reply.status(404).send({
          code: "HOLIDAY_NOT_FOUND",
          message: "Feriado não encontrado.",
        } satisfies ApiError);
      return reply.status(204).send();
    },
  );

  app.get("/professionals", { preHandler: authenticate }, async (request) =>
    repository.listProfessionals(request.user.clinicId),
  );

  app.post(
    "/professionals",
    { preHandler: authenticate },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await repository.createProfessional(
            request.user.clinicId,
            professionalInputSchema.parse(request.body),
          ),
        ),
  );

  // Expediente semanal (DP1): leitura de todas (filiais da leitura) e de uma profissional.
  // Não restringe a agenda; é a fonte dos horários livres.
  const professionalNotFound = () =>
    new DomainError(
      "PROFESSIONAL_NOT_FOUND",
      "Profissional não encontrado.",
      404,
    );
  const professionalParams = z.object({ id: z.uuid() });
  app.get(
    "/professionals/availability",
    { preHandler: authenticate },
    async (request) =>
      repository.listProfessionalAvailability(request.user.clinicId),
  );
  app.get(
    "/professionals/:id/availability",
    { preHandler: authenticate },
    async (request) => {
      const params = professionalParams.safeParse(request.params);
      const availability =
        params.success &&
        (await repository.getProfessionalAvailability(
          request.user.clinicId,
          params.data.id,
        ));
      if (!availability) throw professionalNotFound();
      return availability;
    },
  );
  app.put(
    "/professionals/:id/availability",
    { preHandler: authenticate },
    async (request) => {
      const params = professionalParams.safeParse(request.params);
      if (!params.success) throw professionalNotFound();
      const availability = await repository.saveProfessionalAvailability(
        request.user.clinicId,
        request.user.sub,
        params.data.id,
        professionalAvailabilityInputSchema.parse(request.body),
      );
      if (!availability) throw professionalNotFound();
      return availability;
    },
  );

  app.get("/rooms", { preHandler: authenticate }, async (request) =>
    repository.listRooms(request.user.clinicId),
  );

  app.post("/rooms", { preHandler: authenticate }, async (request, reply) =>
    reply
      .status(201)
      .send(
        await repository.createRoom(
          request.user.clinicId,
          roomInputSchema.parse(request.body),
        ),
      ),
  );

  // O valor da sessão avulsa (plano avulso do serviço) acompanha a lista para a agenda.
  app.get("/services", { preHandler: authenticate }, async (request) => {
    const [services, templates] = await Promise.all([
      repository.listServices(request.user.clinicId),
      repository.listPlanTemplates(request.user.clinicId),
    ]);
    const prices = singlePlanSessionPrices(templates);
    return services.map((service) => ({
      ...service,
      singleSessionPriceInCents: prices.get(service.id) ?? null,
    }));
  });

  // Serviço é só cadastro: o valor fica no plano avulso (Configurações › Planos).
  app.post(
    "/services",
    { preHandler: authenticate },
    async (request, reply) => {
      const service = await repository.createService(
        request.user.clinicId,
        serviceInputSchema.parse(request.body),
      );
      return reply.status(201).send(service);
    },
  );

  app.get(
    "/appointments/options",
    { preHandler: authenticate },
    async (request): Promise<ClinicalAppointmentOption[]> => {
      const { from, to } = z
        .object({
          from: z.iso.datetime({ offset: true }),
          to: z.iso.datetime({ offset: true }),
        })
        .parse(request.query);
      const appointments = await repository.listAppointments(
        request.user.clinicId,
        from,
        to,
      );
      return (
        appointments
          // Evolução só para atendimento já iniciado (início − 15 min).
          .filter((item) => item.patientId && isAppointmentStarted(item))
          .map(
            ({
              id,
              patientId,
              startsAt,
              patientName,
              professionalName,
              status,
            }) => ({
              id,
              ...(patientId ? { patientId } : {}),
              startsAt,
              patientName,
              professionalName,
              status,
            }),
          )
      );
    },
  );

  app.get("/appointments", { preHandler: authenticate }, async (request) => {
    const query = request.query as { from?: string; to?: string };
    // Ficha do cliente (PG10): só os atendimentos dele, filtrados no banco.
    const { patientId } = z
      .object({ patientId: z.uuid().optional() })
      .parse({
        patientId:
          (request.query as { patientId?: string }).patientId || undefined,
      });
    if (!query.from || !query.to)
      throw new DomainError(
        "DATE_RANGE_REQUIRED",
        "Informe o período da agenda.",
      );
    return inProfessionalScope(
      await repository.listAppointments(
        request.user.clinicId,
        query.from,
        query.to,
        patientId,
      ),
      await professionalScope(request),
    );
  });

  // Atendimentos passados ainda agendados/confirmados (QC2): o instante é absoluto, então
  // "agora" no servidor vale para o fuso da clínica.
  app.get(
    "/appointments/pending-finalization",
    { preHandler: authenticate },
    async (request) => {
      // Com a finalização automática ligada, o que já venceu sai desta lista agora.
      await autoFinalizer.run(request.user.clinicId, { force: true });
      return inProfessionalScope(
        await repository.listPendingFinalizationAppointments(
          request.user.clinicId,
          new Date().toISOString(),
        ),
        await professionalScope(request),
      );
    },
  );

  // Pendentes de finalização paginados (PG8): busca, filtros e página no banco.
  app.get(
    "/appointments/pending-finalization/page",
    { preHandler: authenticate },
    async (request) => {
      const query = pendingFinalizationPageQuerySchema.parse(request.query);
      await autoFinalizer.run(request.user.clinicId, { force: true });
      return repository.listPendingFinalizationPage(
        request.user.clinicId,
        new Date().toISOString(),
        query,
        await professionalScope(request),
      );
    },
  );

  // Total sem filtros e opções de profissional e serviço da lista a finalizar.
  app.get(
    "/appointments/pending-finalization/options",
    { preHandler: authenticate },
    async (request) => {
      await autoFinalizer.run(request.user.clinicId, { force: true });
      return repository.getPendingFinalizationOptions(
        request.user.clinicId,
        new Date().toISOString(),
        await professionalScope(request),
      );
    },
  );

  // Atendimentos realizados no período (pela equipe ou pela finalização automática).
  app.get(
    "/appointments/completed",
    { preHandler: authenticate },
    async (request) => {
      const { from, to } = completedAppointmentsQuerySchema.parse(
        request.query,
      );
      await autoFinalizer.run(request.user.clinicId, { force: true });
      const appointments = await repository.listAppointments(
        request.user.clinicId,
        from,
        to,
      );
      return inProfessionalScope(
        appointments.filter(
          (item) =>
            item.status === "completed" &&
            Date.parse(item.startsAt) >= Date.parse(from),
        ),
        await professionalScope(request),
      );
    },
  );

  /** Promoções de campanhas (automáticas e manuais) que o cliente pode usar se agendar hoje. */
  app.get(
    "/appointments/promotions",
    { preHandler: authenticate },
    async (request) => {
      const { patientId } = z
        .object({ patientId: z.uuid() })
        .parse(request.query);
      return loadAppointmentPromotionOffers(
        repository,
        request.user.clinicId,
        patientId,
      );
    },
  );

  /** Experimentais já marcadas do cliente ou do lead: aviso "Já fez experimental" (EX2). */
  app.get(
    "/appointments/trials",
    { preHandler: authenticate },
    async (request) => {
      const query = z
        .object({ patientId: z.uuid().optional(), leadId: z.uuid().optional() })
        .refine((value) => Boolean(value.patientId) !== Boolean(value.leadId), {
          message: "Informe o cliente ou o lead.",
          path: ["patientId"],
        })
        .parse(request.query);
      return repository.listTrialAppointments(
        request.user.clinicId,
        query.patientId
          ? { patientId: query.patientId }
          : { leadId: query.leadId ?? "" },
      );
    },
  );

  /**
   * De onde sai o valor de cada sessão do serviço para o cliente (saldo dos planos e plano
   * avulso): alimenta o resumo do agendamento.
   */
  app.get(
    "/appointments/pricing",
    { preHandler: authenticate },
    async (request) => {
      const { patientId, serviceId, startsAt } = z
        .object({
          patientId: z.uuid(),
          serviceId: z.uuid(),
          startsAt: z.iso.datetime({ offset: true }).optional(),
        })
        .parse(request.query);
      const clinicId = request.user.clinicId;
      const [plans, templates, today] = await Promise.all([
        repository.listPatientPlans(clinicId, patientId),
        repository.listPlanTemplates(clinicId),
        clinicToday(repository, clinicId),
      ]);
      const date = startsAt
        ? clinicDateOf(
            new Date(startsAt),
            (await repository.getClinicSettings(clinicId))?.timezone ??
              DEFAULT_CLINIC_TIMEZONE,
          )
        : today;
      return appointmentPricing(
        serviceId,
        plans.filter((plan) => !plan.sourceAppointmentId),
        templates,
        date,
      );
    },
  );

  app.post(
    "/appointments",
    { preHandler: authenticate },
    async (request, reply) => {
      const { promotion, ...input } = appointmentCreateInputSchema.parse(
        request.body,
      );
      await assertNoHoliday(request.user.clinicId, [input.startsAt]);
      await assertServiceAvailable(request.user.clinicId, [input]);
      await assertAppointmentPlan(repository, request.user.clinicId, input, [
        input.startsAt,
      ]);
      const redemption = promotion
        ? await resolveAppointmentPromotion(
            repository,
            request.user.clinicId,
            input.patientId,
            promotion,
          )
        : undefined;
      const appointment = await repository.createAppointment(
        request.user.clinicId,
        input,
        { promotion: redemption },
      );
      // Depois do commit: o aviso (TG3) não participa da gravação.
      await publishAppointmentsCreated(
        events,
        request.user.clinicId,
        request.user.sub,
        [appointment],
      );
      const [updated] = await refreshPastAppointments(request.user.clinicId, [
        appointment,
      ]);
      return reply.status(201).send(updated);
    },
  );

  app.post(
    "/appointments/recurring",
    { preHandler: authenticate },
    async (request, reply) => {
      const { promotion, ...input } =
        recurringAppointmentCreateInputSchema.parse(request.body);
      // Mesmas datas que os repositórios geram para cada ocorrência.
      const occurrences = recurringOccurrenceStarts(input);
      await assertNoHoliday(request.user.clinicId, occurrences);
      await assertServiceAvailable(request.user.clinicId, [input]);
      await assertAppointmentPlan(
        repository,
        request.user.clinicId,
        input,
        occurrences,
      );
      const redemption = promotion
        ? await resolveAppointmentPromotion(
            repository,
            request.user.clinicId,
            input.patientId,
            promotion,
          )
        : undefined;
      const appointments = await repository.createRecurringAppointments(
        request.user.clinicId,
        input,
        { promotion: redemption },
      );
      // Um evento para a série inteira: o aviso resume as sessões.
      await publishAppointmentsCreated(
        events,
        request.user.clinicId,
        request.user.sub,
        appointments,
      );
      return reply
        .status(201)
        .send(
          await refreshPastAppointments(request.user.clinicId, appointments),
        );
    },
  );

  /**
   * Só leitura: conflitos dos horários planejados (ex.: sessões de um plano avulso antes de
   * fechar a contratação). Devolve um item por horário em conflito; a gravação continua
   * recusando com 409 o que conflitar.
   */
  app.post(
    "/appointments/conflicts",
    { preHandler: authenticate },
    async (request) => {
      const { items } = agendaConflictCheckInputSchema.parse(request.body);
      const clinicId = request.user.clinicId;
      await assertServiceAvailable(clinicId, items);
      const services = await repository.listServices(clinicId);
      const slots = items.flatMap((item) => {
        const service = services.find(
          (candidate) => candidate.id === item.serviceId,
        );
        if (!service) return [];
        const startsAt = new Date(item.startsAt);
        return [
          {
            key: item.key,
            professionalId: item.professionalId,
            roomId: item.roomId,
            startsAt: startsAt.toISOString(),
            endsAt: new Date(
              startsAt.getTime() + service.durationMinutes * 60_000,
            ).toISOString(),
          },
        ];
      });
      if (slots.length !== items.length)
        throw new DomainError(
          "RELATED_RECORD_NOT_FOUND",
          "Serviço não encontrado.",
          404,
        );
      const dates = slots.map((slot) => saoPauloToday(new Date(slot.startsAt)));
      const sorted = [...dates].sort();
      const holidays = await repository.listHolidays(
        clinicId,
        sorted[0]!,
        sorted[sorted.length - 1]!,
      );
      const found = new Map(
        (await repository.findAgendaConflicts(clinicId, slots)).map(
          (conflict) => [conflict.key, conflict],
        ),
      );
      return slots.flatMap((slot, index) => {
        const holiday = holidays.find((item) => item.date === dates[index]);
        if (holiday)
          return [
            agendaConflict(slot.key, "holiday", `Feriado: ${holiday.name}`),
          ];
        const stored = found.get(slot.key);
        if (stored) return [stored];
        const clash = slots.some(
          (other, position) =>
            position !== index &&
            (other.professionalId === slot.professionalId ||
              other.roomId === slot.roomId) &&
            other.startsAt < slot.endsAt &&
            other.endsAt > slot.startsAt,
        );
        return clash ? [agendaConflict(slot.key, "batch")] : [];
      });
    },
  );

  app.post(
    "/appointments/:id/successor",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const input = appointmentRescheduleInputSchema.parse(request.body);
      const current = z.uuid().safeParse(id).success
        ? await repository.findAppointment(request.user.clinicId, id)
        : null;
      if (!current)
        return reply.status(404).send({
          code: "APPOINTMENT_NOT_FOUND",
          message: "Atendimento não encontrado.",
        });
      if (
        !["no_show", "excused_absence", "professional_absence"].includes(
          current.status,
        )
      )
        throw new DomainError(
          "APPOINTMENT_SUCCESSOR_FORBIDDEN",
          "Este atendimento não é uma ausência.",
          409,
        );
      await assertNoHoliday(request.user.clinicId, [input.startsAt]);
      await assertMovedServiceAvailable(request.user.clinicId, id, input);
      const planId = input.planId ?? current.planId;
      // A reposição preserva a experimental original, mesmo após a compra de um plano.
      if (current.visitType !== "trial")
        await assertAppointmentPlan(
          repository,
          request.user.clinicId,
          { ...current, planId },
          [input.startsAt],
          id,
        );
      return reply
        .status(201)
        .send(
          await repository.createAbsenceSuccessor(
            request.user.clinicId,
            request.user.sub,
            id,
            { ...input, ...(planId ? { planId } : {}) },
          ),
        );
    },
  );
  app.put(
    "/appointments/:id/schedule",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const input = appointmentRescheduleInputSchema.parse(request.body);
      const current = z.uuid().safeParse(id).success
        ? await repository.findAppointment(request.user.clinicId, id)
        : null;
      if (!current)
        return reply.status(404).send({
          code: "APPOINTMENT_NOT_FOUND",
          message: "Atendimento não encontrado.",
        });
      if (!["scheduled", "confirmed"].includes(current.status))
        throw new DomainError(
          "APPOINTMENT_RESCHEDULE_FORBIDDEN",
          "Somente atendimentos agendados ou confirmados podem ser reagendados.",
          409,
        );
      await assertNoHoliday(request.user.clinicId, [input.startsAt]);
      await assertMovedServiceAvailable(request.user.clinicId, id, input);
      const planId = input.planId ?? current.planId;
      // Remarcar sem plano vinculado (agendado antes da AP3) não exige contratação nova.
      const changed =
        Boolean(planId) &&
        (new Date(input.startsAt).getTime() !== Date.parse(current.startsAt) ||
          input.professionalId !== current.professionalId ||
          input.roomId !== current.roomId ||
          planId !== current.planId);
      if (changed)
        await assertAppointmentPlan(
          repository,
          request.user.clinicId,
          { ...current, planId },
          [input.startsAt],
          id,
        );
      const appointment = await repository.rescheduleAppointment(
        request.user.clinicId,
        request.user.sub,
        id,
        { ...input, ...(planId ? { planId } : {}) },
      );
      if (!appointment)
        return reply.status(404).send({
          code: "APPOINTMENT_NOT_FOUND",
          message: "Atendimento não encontrado.",
        });
      await reconcileChangedCommissions(
        repository,
        request,
        { appointmentIds: [id] },
        "atendimento remarcado.",
      );
      return appointment;
    },
  );

  // Editar (QM6): serviço, sala e observação; data, horário e profissional são da remarcação.
  app.patch(
    "/appointments/:id",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const input = appointmentUpdateInputSchema.parse(request.body);
      const current = z.uuid().safeParse(id).success
        ? await repository.findAppointment(request.user.clinicId, id)
        : null;
      if (!current)
        return reply.status(404).send({
          code: "APPOINTMENT_NOT_FOUND",
          message: "Atendimento não encontrado.",
        } satisfies ApiError);
      if (!["scheduled", "confirmed"].includes(current.status))
        throw new DomainError(
          "APPOINTMENT_UPDATE_FORBIDDEN",
          "Somente atendimentos agendados ou confirmados podem ser editados.",
          409,
        );
      await assertServiceAvailable(request.user.clinicId, [
        {
          serviceId: input.serviceId,
          professionalId: current.professionalId,
          roomId: input.roomId,
        },
      ]);
      const patientChanged =
        input.patientId !== undefined && input.patientId !== current.patientId;
      if (patientChanged && !current.patientId)
        throw new DomainError(
          "APPOINTMENT_UPDATE_FORBIDDEN",
          "Converta o lead pelo cadastro antes de trocar o cliente.",
          409,
        );
      if (
        patientChanged ||
        input.serviceId !== current.serviceId ||
        input.planId !== undefined
      ) {
        const planId =
          input.planId ?? (patientChanged ? undefined : current.planId);
        await assertAppointmentPlan(
          repository,
          request.user.clinicId,
          {
            ...current,
            patientId: input.patientId ?? current.patientId,
            serviceId: input.serviceId,
            planId,
          },
          [current.startsAt],
          id,
        );
        if (planId) input.planId = planId;
      }
      const appointment = await repository.updateAppointment(
        request.user.clinicId,
        request.user.sub,
        id,
        input,
      );
      if (!appointment)
        return reply.status(404).send({
          code: "APPOINTMENT_NOT_FOUND",
          message: "Atendimento não encontrado.",
        } satisfies ApiError);
      await reconcileChangedCommissions(
        repository,
        request,
        { appointmentIds: [id] },
        "atendimento editado.",
      );
      return appointment;
    },
  );

  app.get(
    "/appointments/:id/reschedules",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const events = await repository.listAppointmentReschedules(
        request.user.clinicId,
        id,
      );
      if (!events)
        return reply.status(404).send({
          code: "APPOINTMENT_NOT_FOUND",
          message: "Atendimento não encontrado.",
        });
      return events;
    },
  );

  app.patch(
    "/appointments/:id/status",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const { status, absenceReason } = appointmentStatusInputSchema.parse(
        request.body,
      );
      assertPermissions(
        request,
        status === "cancelled" ? "agenda.cancel" : "agenda.attendance",
      );
      const appointment = await repository.updateAppointmentStatus(
        request.user.clinicId,
        id,
        status,
        absenceReason,
        request.user.sub,
      );
      if (!appointment)
        return reply.status(404).send({
          code: "APPOINTMENT_NOT_FOUND",
          message: "Atendimento não encontrado.",
        });
      await reconcileChangedCommissions(
        repository,
        request,
        { appointmentIds: [id] },
        "situação do atendimento alterada.",
      );
      return appointment;
    },
  );

  app.get("/schedule-blocks", { preHandler: authenticate }, async (request) => {
    const query = request.query as { from?: string; to?: string };
    if (!query.from || !query.to)
      throw new DomainError(
        "DATE_RANGE_REQUIRED",
        "Informe o período da agenda.",
      );
    return inProfessionalScope(
      await repository.listScheduleBlocks(
        request.user.clinicId,
        query.from,
        query.to,
      ),
      await professionalScope(request),
    );
  });

  app.post(
    "/schedule-blocks",
    { preHandler: authenticate },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await repository.createScheduleBlock(
            request.user.clinicId,
            scheduleBlockInputSchema.parse(request.body),
          ),
        ),
  );

  app.post(
    "/schedule-blocks/:id/cancel",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const block = await repository.cancelScheduleBlock(
        request.user.clinicId,
        id,
      );
      if (!block)
        return reply.status(404).send({
          code: "SCHEDULE_BLOCK_NOT_FOUND",
          message: "Bloqueio não encontrado.",
        });
      return block;
    },
  );

  app.post(
    "/leads/:id/appointments",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const input = leadAppointmentInputSchema.parse(request.body);
      await assertAppointmentPlan(repository, request.user.clinicId, input, [
        input.startsAt,
      ]);
      await assertNoHoliday(request.user.clinicId, [input.startsAt]);
      await assertServiceAvailable(request.user.clinicId, [input]);
      const appointment = await repository.createLeadAppointment(
        request.user.clinicId,
        id,
        input,
      );
      if (!appointment)
        return reply.status(404).send({
          code: "LEAD_NOT_FOUND",
          message: "Lead não encontrado.",
        });
      // Aula experimental de lead também é agendamento: entra no aviso.
      await publishAppointmentsCreated(
        events,
        request.user.clinicId,
        request.user.sub,
        [appointment],
      );
      const [updated] = await refreshPastAppointments(request.user.clinicId, [
        appointment,
      ]);
      return reply.status(201).send(updated);
    },
  );
}
