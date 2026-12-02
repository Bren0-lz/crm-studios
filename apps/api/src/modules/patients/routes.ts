import { automaticPatientTagger } from "./automatic-tags.js";
import { clientSegments } from "./client-segments.js";
import { clinicDateOf } from "../finance/daily-cash.js";
import {
  guidedSales,
  guidedSubscriptions,
  guidedWaitlist,
} from "./guided-plans.js";
import {
  matchesPatientProfile,
  matchesPatientSegment,
  guidedPatientInputSchema,
  automaticPatientTagDisplay,
  automaticPatientTagKeySchema,
  automaticPatientTagUpdateSchema,
  type AutomaticPatientTagKey,
  patientTagKey,
  patientExportFilterSchema,
  patientAuditLabels,
  patientInputSchema,
  patientUpdateInputSchema,
  patientListQuerySchema,
  patientPageFilterSchema,
  patientPageQuerySchema,
  type PatientListContext,
  patientTagInputSchema,
  patientTagUpdateSchema,
  samePatientDiscount,
  saoPauloToday,
  type AppModule,
  type GuidedPatientInput,
  type GuidedPatientResult,
  type Patient,
  type PatientInput,
  type PatientImportResult,
  type PatientOption,
} from "@crm/contracts";
import { z } from "zod";
import type { RouteContext } from "../../infrastructure/route-context.js";
import { publishAppointmentsCreated } from "../../infrastructure/domain-events.js";
import { DomainError, patientTagDuplicateError } from "../../repository.js";
import {
  filterPatientsForExport,
  patientLeadOriginLabels,
  patientsToCsv,
  patientsToXlsx,
} from "./patient-export.js";

/**
 * Quantas cobranças já usaram o desconto é gravado pelo sistema: a tela não define. O mesmo
 * desconto (tipo, valor e alcance) mantém a contagem; um desconto novo começa do zero.
 */
function withDiscountUsage<T extends Pick<PatientInput, "discount">>(
  input: T,
  current?: Pick<Patient, "discount"> | null,
): T {
  if (!input.discount) return input;
  const { usedCharges: _ignored, ...discount } = input.discount;
  void _ignored;
  const usedCharges = samePatientDiscount(current?.discount, input.discount)
    ? (current?.discount?.usedCharges ?? 0)
    : 0;
  return {
    ...input,
    discount: { ...discount, ...(usedCharges ? { usedCharges } : {}) },
  };
}

/** Motivo de cada etiqueta automática, na mensagem de quem tenta criá-la à mão. */
const automaticTagReasons: Record<AutomaticPatientTagKey, string> = {
  overdue_payment: "clientes com parcela vencida",
  missing_cpf: "clientes sem CPF",
  invalid_cpf: "clientes importados com CPF errado",
  missing_phone: "clientes sem telefone",
  incomplete_registration:
    "clientes importados sem WhatsApp ou sem contato de emergência",
  missing_email: "clientes importados sem e-mail",
};
export function registerPatientsRoutes(context: RouteContext) {
  const {
    app,
    authenticate,
    repository,
    withConfiguredTags,
    assertPermissions,
    assertNoHoliday,
    assertServiceAvailable,
    assertInstallmentsAllowed,
    withServerFirstCharge,
    patientTagNotFound,
    analyzePatientImport,
    recordChanges,
    requestAccess,
    events,
  } = context;

  const taggerFor = (request: Parameters<typeof requestAccess.get>[0]) =>
    automaticPatientTagger(
      repository,
      request.user.clinicId,
      requestAccess.get(request)?.modules ?? [],
    );

  /**
   * "Pagamento atrasado" (QC7), "Falta CPF" (B6-05), "Falta telefone", "Cadastro incompleto" e "Sem e-mail" (CD3)
   * são automáticas: não podem ser criadas nem renomeadas à mão — nem com o nome padrão nem com
   * o nome que a clínica deu a elas (AT1).
   */
  async function assertManualTagName(
    clinicId: string,
    name: string | undefined,
  ) {
    if (name === undefined) return;
    const key = patientTagKey(name);
    const automatic = (
      await repository.listAutomaticPatientTags(clinicId)
    ).find(
      (tag) =>
        patientTagKey(tag.defaultName) === key ||
        patientTagKey(tag.name) === key,
    );
    if (!automatic) return;
    throw new DomainError(
      "PATIENT_TAG_AUTOMATIC",
      `“${automatic.name}” é uma etiqueta automática: aparece sozinha para ${automaticTagReasons[automatic.key]}.`,
      400,
    );
  }

  /**
   * Nome novo de uma etiqueta automática: não pode repetir uma etiqueta configurada nem o nome
   * (padrão ou atual) de outra automática.
   */
  async function assertAutomaticTagName(
    clinicId: string,
    key: AutomaticPatientTagKey,
    name: string | undefined,
  ) {
    if (name === undefined) return;
    const nameKey = patientTagKey(name);
    const [manual, automatic] = await Promise.all([
      repository.listPatientTags(clinicId),
      repository.listAutomaticPatientTags(clinicId),
    ]);
    if (
      manual.some((tag) => patientTagKey(tag.name) === nameKey) ||
      automatic.some(
        (tag) =>
          tag.key !== key &&
          (patientTagKey(tag.defaultName) === nameKey ||
            patientTagKey(tag.name) === nameKey),
      )
    )
      throw patientTagDuplicateError(name);
  }

  app.get("/patients/segments", { preHandler: authenticate }, async (request) =>
    clientSegments(
      repository,
      request.user.clinicId,
      requestAccess.get(request)?.permissions.includes("finance.view"),
    ),
  );
  app.get("/patients", { preHandler: authenticate }, async (request) => {
    const query = patientListQuerySchema.parse(request.query);
    const clinicId = request.user.clinicId;
    if (query.segment === "pending" || query.segment === "overdue")
      assertPermissions(request, "finance.view");
    const summary = query.segment
      ? await clientSegments(
          repository,
          clinicId,
          requestAccess.get(request)?.permissions.includes("finance.view"),
        )
      : [];
    const tag = await taggerFor(request);
    const patients = (await repository.listPatients(clinicId, query.search))
      .map(tag)
      .filter(
        (patient) =>
          matchesPatientProfile(patient, query) &&
          matchesPatientSegment(
            summary.find((item) => item.patientId === patient.id),
            query.segment,
          ),
      );
    if (!query.withoutGroup) return patients;
    const ids = new Set(
      await repository.listSubscriberIdsWithoutGroup(clinicId),
    );
    return patients.filter((patient) => ids.has(patient.id));
  });

  /**
   * Dados do momento da lista paginada (PG2): dia da clínica e horizonte de renovação (como
   * `clientSegments`), mês dos aniversariantes e o corte de "Pagamento atrasado" (só para quem
   * vê o Financeiro, como `automaticPatientTagger`).
   */
  async function patientListContext(
    request: Parameters<typeof requestAccess.get>[0],
  ): Promise<PatientListContext> {
    const settings = await repository.getClinicSettings(request.user.clinicId),
      timezone = settings?.timezone ?? "America/Sao_Paulo",
      today = clinicDateOf(new Date(), timezone);
    return {
      today,
      renewalHorizon: clinicDateOf(
        new Date(Date.now() + 30 * 86400000),
        timezone,
      ),
      birthMonth: Number(today.slice(5, 7)),
      overdueToday: (requestAccess.get(request)?.modules ?? []).includes(
        "finance",
      )
        ? saoPauloToday()
        : null,
    };
  }

  // Lista paginada no servidor (PG2): filtros, segmento e ordenação no banco.
  app.get("/patients/page", { preHandler: authenticate }, async (request) => {
    const query = patientPageQuerySchema.parse(request.query);
    if (query.segment === "pending" || query.segment === "overdue")
      assertPermissions(request, "finance.view");
    const [page, tag] = await Promise.all([
      repository.listPatientPage(
        request.user.clinicId,
        query,
        await patientListContext(request),
      ),
      taggerFor(request),
    ]);
    return { ...page, items: page.items.map(tag) };
  });

  // Contagem das etiquetas (chips do filtro) e total com os mesmos filtros da lista paginada.
  app.get(
    "/patients/tag-counts",
    { preHandler: authenticate },
    async (request) => {
      const filter = patientPageFilterSchema.parse(request.query);
      if (filter.segment === "pending" || filter.segment === "overdue")
        assertPermissions(request, "finance.view");
      return repository.countPatientTags(
        request.user.clinicId,
        filter,
        await patientListContext(request),
      );
    },
  );

  // Valores distintos dos campos de perfil para os selects de "Dados cadastrais e segmentos".
  app.get(
    "/patients/filter-options",
    { preHandler: authenticate },
    async (request) =>
      repository.listPatientFilterOptions(request.user.clinicId),
  );

  // Lista mínima de apoio (D11): só id, nome e etiquetas, para telas que escolhem o cliente.
  app.get(
    "/patients/options",
    { preHandler: authenticate },
    async (request) => {
      const { search } = patientListQuerySchema
        .pick({ search: true })
        .parse(request.query);
      const [patients, tag] = await Promise.all([
        repository.listPatients(request.user.clinicId, search),
        taggerFor(request),
      ]);
      return patients.map(tag).map(({ id, fullName, tags }): PatientOption => ({
        id,
        fullName,
        tags,
      }));
    },
  );

  // Lista mínima paginada (PG9): busca pelo nome no banco, em ordem alfabética, para telas
  // que escolhem o cliente numa lista (Prontuários). Mesmo acesso de `/patients/options`.
  app.get(
    "/patients/options/page",
    { preHandler: authenticate },
    async (request) => {
      const { search, offset, limit } = patientPageQuerySchema
        .pick({ search: true, offset: true, limit: true })
        .parse(request.query);
      const [page, tag] = await Promise.all([
        repository.listPatientPage(
          request.user.clinicId,
          patientPageQuerySchema.parse({ search, offset, limit }),
          await patientListContext(request),
        ),
        taggerFor(request),
      ]);
      return {
        ...page,
        items: page.items
          .map(tag)
          .map(({ id, fullName, tags }): PatientOption => ({
            id,
            fullName,
            tags,
          })),
      };
    },
  );

  app.get(
    "/patients/export",
    { preHandler: authenticate },
    async (request, reply) => {
      const { format, columns, ...filters } = patientExportFilterSchema.parse(
        request.query,
      );
      const clinicId = request.user.clinicId;
      const today = saoPauloToday();
      if (filters.segment === "pending" || filters.segment === "overdue")
        assertPermissions(request, "finance.view");
      const segments = filters.segment
        ? await clientSegments(
            repository,
            clinicId,
            requestAccess.get(request)?.permissions.includes("finance.view"),
          )
        : [];
      const [patients, plans, withoutGroupIds, tag, leadOrigins, automatic] =
        await Promise.all([
          repository.listPatients(clinicId, filters.search),
          filters.activePlan === undefined
            ? Promise.resolve([])
            : repository.listPatientPlans(clinicId),
          filters.withoutGroup
            ? repository.listSubscriberIdsWithoutGroup(clinicId)
            : Promise.resolve(null),
          taggerFor(request),
          columns.includes("leadOrigin")
            ? repository.listPatientLeadOrigins(clinicId)
            : Promise.resolve([]),
          repository.listAutomaticPatientTags(clinicId),
        ]);
      const extras = {
        leadOrigins: patientLeadOriginLabels(leadOrigins),
        tagLabel: automaticPatientTagDisplay(automatic).label,
      };
      const filtered = filterPatientsForExport(
        patients.map(tag).filter((patient) =>
          matchesPatientSegment(
            segments.find((item) => item.patientId === patient.id),
            filters.segment,
          ),
        ),
        plans,
        { format, columns, ...filters },
        today,
      );
      const withoutGroup = withoutGroupIds && new Set(withoutGroupIds);
      const rows = withoutGroup
        ? filtered.filter((patient) => withoutGroup.has(patient.id))
        : filtered;
      await repository.recordAdminAuditEvent(
        clinicId,
        request.user.sub,
        "patients.exported",
        "patient",
        { format, columns, filters, count: rows.length },
      );
      const fileName = `clientes-${today}.${format}`;
      reply.header("Content-Disposition", `attachment; filename="${fileName}"`);
      if (format === "xlsx")
        return reply
          .header(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          )
          .send(await patientsToXlsx(rows, columns, extras));
      return reply
        .header("Content-Type", "text/csv; charset=utf-8")
        .send(patientsToCsv(rows, columns, extras));
    },
  );

  app.post(
    "/patients",
    { preHandler: authenticate },
    async (request, reply) => {
      const clinicId = request.user.clinicId;
      const patient = await repository.createPatient(
        clinicId,
        await withConfiguredTags(
          clinicId,
          withDiscountUsage(patientInputSchema.parse(request.body)),
        ),
      );
      // Depois do commit: aviso de cliente novo (TG3).
      await events.publish({
        type: "patient.created",
        clinicId,
        actorUserId: request.user.sub,
        patientId: patient.id,
        fullName: patient.fullName,
        cpf: patient.cpf,
        origin: "form",
      });
      return reply.status(201).send(patient);
    },
  );

  /**
   * Cadastro guiado: o `ROUTE_ACCESS` exige editar Clientes; aqui exige também editar o módulo
   * do passo (Agenda, Planos e, com turma, Turmas), com o mesmo 403 das guardas.
   */
  app.post(
    "/patients/guided",
    { preHandler: authenticate },
    async (request, reply) => {
      const parsed = guidedPatientInputSchema.parse(request.body);
      const clinicId = request.user.clinicId;
      // 1º pagamento proporcional recalculado aqui, com a turma de cada plano.
      let input: GuidedPatientInput = parsed;
      if (parsed.next === "plan") {
        const additionalPlans = parsed.additionalPlans
          ? await Promise.all(
              parsed.additionalPlans.map(
                async (item) =>
                  ({
                    ...item,
                    plan: await withServerFirstCharge(
                      clinicId,
                      item.plan,
                      "groupId" in item ? item.groupId : undefined,
                    ),
                  }) as typeof item,
              ),
            )
          : undefined;
        input = {
          ...parsed,
          plan: await withServerFirstCharge(
            clinicId,
            parsed.plan,
            parsed.groupId,
          ),
          ...(additionalPlans ? { additionalPlans } : {}),
        };
      } else if (parsed.next === "single")
        input = {
          ...parsed,
          plan: await withServerFirstCharge(clinicId, parsed.plan),
        };
      const sales = guidedSales(input);
      const booked = sales.flatMap((sale) => sale.appointments);
      assertPermissions(
        request,
        "patients.create",
        // LC1: cadastro vindo do lead também converte o lead.
        ...(input.leadId ? ["crm.convert" as const] : []),
        ...(input.next === "demonstration" ? ["agenda.create" as const] : []),
        ...(input.next === "plan" || input.next === "single"
          ? ["plans.create" as const]
          : []),
        ...(guidedSubscriptions(input).some((item) => item.groupId)
          ? ["groups.enroll" as const]
          : []),
        ...(guidedWaitlist(input).length ? ["waitlist.manage" as const] : []),
        // Contrato e sessões vendidos junto: as mesmas permissões da contratação de plano.
        ...(sales.some((sale) => sale.appointments.length)
          ? ["agenda.create" as const]
          : []),
        ...(sales.some((sale) => sale.document)
          ? ["contracts.issue" as const, "contracts.status" as const]
          : []),
      );
      const patient = await withConfiguredTags(
        clinicId,
        withDiscountUsage(input.patient),
      );
      if (input.next === "demonstration") {
        await assertNoHoliday(clinicId, [input.appointment.startsAt]);
        await assertServiceAvailable(clinicId, [input.appointment]);
      }
      if (booked.length) {
        await assertNoHoliday(
          clinicId,
          booked.map((item) => item.startsAt),
        );
        await assertServiceAvailable(clinicId, booked);
      }
      // Limite de parcelas da forma e do plano em cada item: principal, adicionais e avulsos.
      if (input.next === "single")
        await assertInstallmentsAllowed(clinicId, input.plan);
      for (const item of guidedSubscriptions(input))
        await assertInstallmentsAllowed(clinicId, item.plan);
      const result: GuidedPatientResult =
        await repository.createPatientWithNextStep(clinicId, request.user.sub, {
          ...input,
          patient,
        });
      // Depois do commit: cliente novo e, se houver, os atendimentos marcados (um aviso só).
      await events.publish({
        type: "patient.created",
        clinicId,
        actorUserId: request.user.sub,
        patientId: result.patient.id,
        fullName: result.patient.fullName,
        cpf: result.patient.cpf,
        origin: input.leadId ? "lead" : "guided",
      });
      await publishAppointmentsCreated(events, clinicId, request.user.sub, [
        ...(result.appointment ? [result.appointment] : []),
        ...(result.appointments ?? []),
        ...(result.additionalPlans ?? []).flatMap(
          (item) => item.appointments ?? [],
        ),
      ]);
      return reply.status(201).send(result);
    },
  );

  app.get("/patient-tags", { preHandler: authenticate }, async (request) =>
    repository.listPatientTags(request.user.clinicId),
  );

  app.get(
    "/patient-tags/automatic",
    { preHandler: authenticate },
    async (request) =>
      repository.listAutomaticPatientTags(request.user.clinicId),
  );

  app.patch(
    "/patient-tags/automatic/:key",
    { preHandler: authenticate },
    async (request, reply) => {
      const key = automaticPatientTagKeySchema.safeParse(
        (request.params as { key: string }).key,
      );
      if (!key.success) return reply.status(404).send(patientTagNotFound);
      const input = automaticPatientTagUpdateSchema.parse(request.body);
      await assertAutomaticTagName(request.user.clinicId, key.data, input.name);
      return repository.updateAutomaticPatientTag(
        request.user.clinicId,
        request.user.sub,
        key.data,
        input,
      );
    },
  );

  app.delete(
    "/patient-tags/automatic/:key",
    { preHandler: authenticate },
    async (request, reply) => {
      const key = automaticPatientTagKeySchema.safeParse(
        (request.params as { key: string }).key,
      );
      if (!key.success) return reply.status(404).send(patientTagNotFound);
      return repository.resetAutomaticPatientTag(
        request.user.clinicId,
        request.user.sub,
        key.data,
      );
    },
  );

  app.post(
    "/patient-tags",
    { preHandler: authenticate },
    async (request, reply) => {
      const input = patientTagInputSchema.parse(request.body);
      await assertManualTagName(request.user.clinicId, input.name);
      return reply
        .status(201)
        .send(
          await repository.createPatientTag(
            request.user.clinicId,
            request.user.sub,
            input,
          ),
        );
    },
  );

  app.patch(
    "/patient-tags/:id",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const input = patientTagUpdateSchema.parse(request.body);
      await assertManualTagName(request.user.clinicId, input.name);
      const tag = z.uuid().safeParse(id).success
        ? await repository.updatePatientTag(
            request.user.clinicId,
            request.user.sub,
            id,
            input,
          )
        : null;
      if (!tag) return reply.status(404).send(patientTagNotFound);
      return tag;
    },
  );

  app.delete(
    "/patient-tags/:id",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const deleted =
        z.uuid().safeParse(id).success &&
        (await repository.deletePatientTag(
          request.user.clinicId,
          request.user.sub,
          id,
        ));
      if (!deleted) return reply.status(404).send(patientTagNotFound);
      return reply.status(204).send();
    },
  );

  app.post(
    "/patients/import/preview",
    { preHandler: authenticate },
    async (request) =>
      analyzePatientImport(request.user.clinicId, request.body),
  );

  app.post(
    "/patients/import",
    { preHandler: authenticate },
    async (request): Promise<PatientImportResult> => {
      const analysis = await analyzePatientImport(
        request.user.clinicId,
        request.body,
      );
      const [firstError] = analysis.errors;
      if (firstError)
        throw new DomainError("PATIENT_IMPORT_INVALID_FILE", firstError, 400);
      // Entrega 10: a linha de um cliente já cadastrado com "Outros" mescla esses dados nele.
      const merges = analysis.rows.filter(
        (row) =>
          row.status === "duplicate" &&
          row.duplicateOf?.kind === "existing" &&
          row.input?.extraFields,
      );
      const inputs = analysis.rows.flatMap((row) =>
        (row.status === "valid" || merges.includes(row)) && row.input
          ? [row.input]
          : [],
      );
      const { created, skipped, updated, createdPatients } =
        await repository.importPatients(request.user.clinicId, inputs);
      // O aviso usa os cadastros confirmados pelo repositório.
      if (created > 0)
        await events.publish({
          type: "patients.imported",
          clinicId: request.user.clinicId,
          actorUserId: request.user.sub,
          patients: createdPatients,
        });
      return {
        created,
        skipped: skipped + analysis.totals.duplicate - merges.length,
        errors: analysis.totals.error,
        updated,
      };
    },
  );

  app.put(
    "/patients/:id",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const input = patientUpdateInputSchema.parse(request.body);
      // Cadastro anterior: base do desconto já usado e do "antes → depois" no histórico.
      const previous = z.uuid().safeParse(id).success
        ? await repository.getPatient(request.user.clinicId, id)
        : null;
      // B6-05: cliente importado pode seguir sem CPF, mas o CPF já gravado não pode ser apagado.
      if (previous?.cpf && !input.cpf)
        throw new DomainError(
          "PATIENT_CPF_REQUIRED",
          "O CPF já cadastrado não pode ser apagado.",
          400,
        );
      // Cliente importado sem telefone segue editável sem ele ("Falta telefone"), mas o telefone
      // já gravado não pode ser apagado.
      if (previous?.phone && !input.phone)
        throw new DomainError(
          "PATIENT_PHONE_REQUIRED",
          "O telefone já cadastrado não pode ser apagado.",
          400,
        );
      // CD1: cadastro antigo sem WhatsApp/contato de emergência segue editável, mas o que já
      // está gravado não pode ser apagado.
      if (previous?.whatsapp && !input.whatsapp)
        throw new DomainError(
          "PATIENT_WHATSAPP_REQUIRED",
          "O WhatsApp já cadastrado não pode ser apagado.",
          400,
        );
      if (
        (previous?.emergencyContactName && !input.emergencyContactName) ||
        (previous?.emergencyContactPhone && !input.emergencyContactPhone) ||
        (previous?.emergencyContactWhatsapp && !input.emergencyContactWhatsapp)
      )
        throw new DomainError(
          "PATIENT_EMERGENCY_CONTACT_REQUIRED",
          "O contato de emergência já cadastrado não pode ser apagado.",
          400,
        );
      const patient = await repository.updatePatient(
        request.user.clinicId,
        id,
        await withConfiguredTags(
          request.user.clinicId,
          withDiscountUsage(input, input.discount ? previous : null),
        ),
      );
      if (!patient)
        return reply.status(404).send({
          code: "PATIENT_NOT_FOUND",
          message: "Cliente não encontrado.",
        });
      recordChanges(request, previous, patient, patientAuditLabels);
      return (await taggerFor(request))(patient);
    },
  );

  app.get(
    "/patients/:id/timeline",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const timeline = z.uuid().safeParse(id).success
        ? await repository.getPatientTimeline(request.user.clinicId, id)
        : null;
      if (!timeline)
        return reply.status(404).send({
          code: "PATIENT_NOT_FOUND",
          message: "Cliente não encontrado.",
        });
      const sourceModules: Record<string, AppModule> = {
        appointment: "agenda",
        plan_created: "plans",
        plan_renewed: "plans",
        plan_cancelled: "plans",
        payment: "finance",
        payment_reversal: "finance",
        contact: "relationship",
        message: "communications",
        satisfaction: "agenda",
        // Edição do cadastro: quem vê a ficha vê o que mudou nela.
        patient_updated: "patients",
      };
      return timeline.filter((item) =>
        requestAccess.get(request)?.modules.includes(sourceModules[item.kind]!),
      );
    },
  );
}
