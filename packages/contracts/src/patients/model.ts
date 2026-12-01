import { patientProfileFilterSchema } from "./segments.js";
import { z } from "zod";
import {
  appointmentInputSchema,
  leadAppointmentInputSchema,
} from "../agenda/model.js";
import { issuedDocumentFieldsSchema } from "../contracts/model.js";
import type { AuditFieldLabel } from "../history-changes.js";
import {
  EXTRA_FIELDS_LABEL,
  extraFieldsSchema,
} from "../common/extra-fields.js";
import {
  patientDiscountDescription,
  patientDiscountSchema,
} from "../plans/discount.js";
import {
  cpfDigits,
  emptyQueryToUndefined,
  isValidCpf,
  optionalPhoneSchema,
  phoneSchema,
  queryBoolean,
  queryList,
} from "../common/model.js";
import {
  autoRenewIssue,
  guidedPlanTermsSchema,
  isRecurringChargeValid,
  planPaymentRecurrenceChosen,
  planPaymentRecurrenceIssue,
  autoRenewPaymentPartsValid,
  autoRenewPaymentPartsIssue,
  recurringSingleChargeIssue,
  planPeriodIssue,
  renewablePlanPeriod,
  validPlanPeriod,
  isSingleSessionPlan,
  singlePlanServicesIssue,
} from "../plans/model.js";
import type {
  ClientAgeBand,
  PatientExportColumn,
  PatientTag,
} from "./types.js";

export const patientStatusSchema = z.enum(["active", "inactive"]);

// O desconto é do plano vendido (ver `plans/discount.ts`); os nomes seguem os antigos.
export {
  applyPatientDiscount,
  defaultPatientDiscountScope,
  discountedInstallments,
  patientDiscountDescription,
  patientDiscountOff,
  patientDiscountRemaining,
  patientDiscountSchema,
  patientDiscountScopeLabels,
  patientDiscountScopeSchema,
  samePatientDiscount,
} from "../plans/discount.js";

/** Tipo de residência do endereço: define quais detalhes o cadastro pede. */
export const patientResidenceTypeSchema = z.enum([
  "house",
  "apartment",
  "condominium",
  "commercial",
  "other",
]);

export const patientResidenceTypeLabels: Record<
  z.infer<typeof patientResidenceTypeSchema>,
  string
> = {
  house: "Casa",
  apartment: "Apartamento",
  condominium: "Casa em condomínio",
  commercial: "Comercial",
  other: "Outro",
};

export const patientProfileSchema = z.object({
  nickname: z.string().trim().max(80).optional(),
  residenceType: patientResidenceTypeSchema.or(z.literal("")).optional(),
  address: z.string().trim().max(300).optional(),
  addressNumber: z.string().trim().max(20).optional(),
  complement: z.string().trim().max(120).optional(),
  buildingName: z.string().trim().max(120).optional(),
  block: z.string().trim().max(40).optional(),
  floor: z.string().trim().max(10).optional(),
  unit: z.string().trim().max(20).optional(),
  referencePoint: z.string().trim().max(200).optional(),
  neighborhood: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(2).optional(),
  postalCode: z.string().trim().max(10).optional(),
  gender: z.enum(["female", "male", "other", "undisclosed", ""]).optional(),
  guardianName: z.string().trim().max(160).optional(),
  guardianPhone: optionalPhoneSchema,
  occupation: z.string().trim().max(120).optional(),
  source: z.string().trim().max(120).optional(),
  level: z.string().trim().max(80).optional(),
  clientSince: z.iso.date().optional().or(z.literal("")),
  imageConsent: z.boolean().optional(),
  interests: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
});

/**
 * Perfil gravado (JSON `profile`): os campos acima e o desconto, que fica fora da
 * importação/exportação. `null` retira o desconto (a edição mescla o perfil).
 */
export const patientStoredProfileSchema = patientProfileSchema.extend({
  discount: patientDiscountSchema.nullable().optional(),
});

export const patientProfileLabels = {
  nickname: "Apelido",
  residenceType: "Tipo de residência",
  address: "Endereço",
  addressNumber: "Número",
  complement: "Complemento",
  buildingName: "Edifício/condomínio",
  block: "Bloco/torre/quadra",
  floor: "Andar",
  unit: "Apartamento/casa",
  referencePoint: "Ponto de referência",
  neighborhood: "Bairro",
  city: "Cidade",
  state: "UF",
  postalCode: "CEP",
  gender: "Gênero",
  guardianName: "Nome do responsável",
  guardianPhone: "Telefone do responsável",
  occupation: "Profissão",
  source: "Origem",
  level: "Nível",
  clientSince: "Cliente desde",
  imageConsent: "Autoriza uso de imagem",
  interests: "Interesses",
} as const;

export function patientProfile(
  input: z.infer<typeof patientStoredProfileSchema>,
) {
  return patientStoredProfileSchema.parse(input);
}

/** Limite das observações do cliente: a tela usa o mesmo número no `maxLength`. */
export const patientNotesMaxLength = 2000;

/** Telefone obrigatório com DDD, com a mesma mensagem para ausente, vazio ou inválido. */
function requiredPhoneSchema(message: string) {
  return z
    .string({ error: message })
    .transform((value) => value.replace(/\D/g, ""))
    .refine((digits) => digits.length === 10 || digits.length === 11, message);
}

/**
 * Cadastro manual (completo, rápido, guiado e conversão de lead): CPF, WhatsApp e contato de
 * emergência obrigatórios (B1-07/B1-10). Quem não tem contato de emergência repete o próprio
 * nome e telefone. A importação e a edição aceitam esses campos vazios (ver abaixo).
 */
export const patientInputSchema = z.object({
  ...patientStoredProfileSchema.shape,
  fullName: z.string().trim().min(3).max(160),
  cpf: z
    .string({ error: "Informe um CPF válido." })
    .trim()
    .transform(cpfDigits)
    .refine((value) => isValidCpf(value), "Informe um CPF válido."),
  email: z.email().optional().or(z.literal("")),
  phone: phoneSchema,
  whatsapp: requiredPhoneSchema("Informe o WhatsApp com DDD."),
  birthDate: z.iso.date().optional().or(z.literal("")),
  emergencyContactName: z
    .string({ error: "Informe o nome do contato de emergência." })
    .trim()
    .min(1, "Informe o nome do contato de emergência.")
    .max(160),
  emergencyContactPhone: requiredPhoneSchema(
    "Informe o telefone do contato de emergência com DDD.",
  ),
  emergencyContactWhatsapp: requiredPhoneSchema(
    "Informe o WhatsApp do contato de emergência com DDD.",
  ),
  notes: z
    .string()
    .trim()
    .max(patientNotesMaxLength)
    .optional()
    .or(z.literal("")),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
});

/**
 * CPF que pode faltar (B6-05): vazio vira `undefined`; preenchido precisa ser válido. Usado só na
 * importação por planilha — no cadastro manual o CPF continua obrigatório.
 */
export const optionalCpfSchema = z
  .string({ error: "Informe um CPF válido." })
  .trim()
  .transform(cpfDigits)
  .refine(
    (value) => value === "" || isValidCpf(value),
    "Informe um CPF válido.",
  )
  .transform((value) => value || undefined)
  .optional();

/**
 * Telefone que pode faltar: na importação (o cliente entra com a etiqueta "Falta telefone") e na
 * edição de quem entrou sem ele (a rota recusa apagar o que já existe). Ausente ou vazio vira "".
 */
export const optionalPatientPhoneSchema = z
  .string()
  .optional()
  .transform((value) => (value ?? "").replace(/\D/g, ""))
  .refine(
    (digits) =>
      digits.length === 0 || digits.length === 10 || digits.length === 11,
    "Informe o telefone com DDD.",
  );

/**
 * WhatsApp e contato de emergência que podem faltar: na importação (CD3) e na edição de quem
 * foi cadastrado antes da regra (a rota recusa apagar o que já existe).
 */
export const patientOptionalContactShape = {
  whatsapp: optionalPhoneSchema,
  emergencyContactName: z.string().trim().max(160).optional().or(z.literal("")),
  emergencyContactPhone: optionalPhoneSchema,
  emergencyContactWhatsapp: optionalPhoneSchema,
};

/**
 * Linha da planilha de importação: igual ao cadastro, mas o CPF, o telefone, o WhatsApp e o
 * contato de emergência podem faltar (B6-05).
 */
export const patientImportInputSchema = patientInputSchema.extend({
  ...patientOptionalContactShape,
  phone: optionalPatientPhoneSchema,
  cpf: optionalCpfSchema,
  /** Colunas mapeadas como "Outros" (entrega 10); a gravação mescla com o que já existe. */
  extraFields: extraFieldsSchema.optional(),
  /** CPF da planilha que não confere: o cliente entra sem CPF e com "CPF inválido". */
  invalidCpf: z.string().trim().max(40).optional(),
});

/**
 * Edição do cliente (`PUT /patients/:id`, B6-05): o CPF pode continuar vazio em quem foi
 * importado sem ele (a etiqueta "Falta CPF" fica até ele ser preenchido); o mesmo vale para o
 * WhatsApp e o contato de emergência de quem foi cadastrado antes da regra. A rota recusa apagar
 * o que já está gravado.
 */
export const patientUpdateInputSchema = patientInputSchema.extend({
  ...patientOptionalContactShape,
  phone: optionalPatientPhoneSchema,
  cpf: optionalCpfSchema,
});

/** Cor das etiquetas criadas sem cor e das importadas na migração 0044. */
export const DEFAULT_PATIENT_TAG_COLOR = "#64748b";

export const patientTagNameSchema = z
  .string()
  .trim()
  .min(1, "Informe o nome da etiqueta.")
  .max(40, "O nome da etiqueta pode ter até 40 caracteres.");

export const patientTagColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Use uma cor no formato #RRGGBB.")
  .transform((value) => value.toLowerCase());

/** `POST /patient-tags`: cor opcional (padrão `DEFAULT_PATIENT_TAG_COLOR`). */
export const patientTagCategorySchema = z.enum([
  "financial",
  "service",
  "status",
]);

export const patientTagCategoryLabels: Record<
  z.infer<typeof patientTagCategorySchema>,
  string
> = {
  financial: "Financeiro",
  service: "Serviço",
  status: "Status",
};

/** Cor padrão de cada categoria (V3): vale quando a etiqueta não tem cor própria. */
export const patientTagCategoryColors: Record<
  z.infer<typeof patientTagCategorySchema>,
  string
> = {
  financial: "#c2410c",
  service: "#0f766e",
  status: "#6d28d9",
};

/** Cor exibida: a escolhida na etiqueta; sem cor própria, a da categoria. */
export function patientTagDisplayColor(
  tag: Pick<PatientTag, "color" | "category">,
): string {
  const color = tag.color?.toLowerCase();
  if (color && color !== DEFAULT_PATIENT_TAG_COLOR.toLowerCase()) return color;
  return tag.category
    ? patientTagCategoryColors[tag.category]
    : DEFAULT_PATIENT_TAG_COLOR;
}

export const patientTagInputSchema = z.object({
  name: patientTagNameSchema,
  color: patientTagColorSchema.default(DEFAULT_PATIENT_TAG_COLOR),
  category: patientTagCategorySchema.optional(),
});

/** `PATCH /patient-tags/:id`: renomear e/ou trocar a cor (ao menos um dos dois). */
export const patientTagUpdateSchema = z
  .object({
    name: patientTagNameSchema.optional(),
    color: patientTagColorSchema.optional(),
    /** null tira a categoria. */
    category: patientTagCategorySchema.nullable().optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.color !== undefined ||
      value.category !== undefined,
    { message: "Informe o novo nome, a nova cor ou a categoria." },
  );

/**
 * Chave de comparação do nome da etiqueta: sem acentos, minúsculas e espaços internos
 * colapsados. Dois nomes com a mesma chave são a mesma etiqueta ("Pós-operatório" =
 * "pos-operatorio").
 */
export function patientTagKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Confere etiquetas informadas contra as configuradas: devolve os nomes oficiais (na grafia
 * configurada, sem repetição, na ordem informada) e as desconhecidas.
 */
export function resolvePatientTags(
  tags: readonly string[],
  configured: readonly Pick<PatientTag, "name">[],
): { tags: string[]; unknown: string[] } {
  const byKey = new Map(
    configured.map((tag) => [patientTagKey(tag.name), tag.name]),
  );
  const resolved: string[] = [];
  const unknown: string[] = [];
  for (const tag of tags) {
    const name = byKey.get(patientTagKey(tag));
    if (name === undefined) {
      if (!unknown.includes(tag)) unknown.push(tag);
    } else if (!resolved.includes(name)) resolved.push(name);
  }
  return { tags: resolved, unknown };
}

/** Colunas aceitas em `GET /patients/export?columns=` (na ordem em que saem no arquivo). */
export const patientExportColumnSchema = z.enum(
  [
    "fullName",
    "recordNumber",
    "cpf",
    "phone",
    "whatsapp",
    "email",
    "birthDate",
    "tags",
    "status",
    "emergencyContactName",
    "emergencyContactPhone",
    "emergencyContactWhatsapp",
    "notes",
    "createdAt",
    "leadOrigin",
    ...patientProfileSchema.keyof().options,
    "extraFields",
  ],
  "Coluna de exportação desconhecida.",
);

export const patientExportColumns = patientExportColumnSchema.options;
export const patientDefaultExportColumns = patientExportColumns.filter(
  (column) =>
    !(column in patientProfileLabels) &&
    column !== "extraFields" &&
    column !== "leadOrigin",
);

/** Cabeçalho pt-BR de cada coluna (coerente com o modelo de importação). */
export const patientExportColumnLabels: Record<PatientExportColumn, string> = {
  ...patientProfileLabels,
  fullName: "Nome",
  recordNumber: "Prontuário",
  cpf: "CPF",
  phone: "Telefone",
  whatsapp: "WhatsApp",
  email: "E-mail",
  birthDate: "Nascimento",
  tags: "Etiquetas",
  status: "Situação",
  emergencyContactName: "Contato de emergência",
  emergencyContactPhone: "Telefone de emergência",
  emergencyContactWhatsapp: "WhatsApp de emergência",
  notes: "Observações",
  createdAt: "Cadastrado em",
  leadOrigin: "Origem: evento/lead",
  extraFields: EXTRA_FIELDS_LABEL,
};

/**
 * Query de `GET /patients/export`. Parâmetros vazios são ignorados.
 * - `format`: `csv` (padrão) ou `xlsx`;
 * - `status`: `active` | `inactive` (ausente = todas as situações);
 * - `tags=a,b`: cliente com **qualquer uma** das etiquetas;
 * - `birthdayMonth=true`: nascimento no mês atual da clínica (`false`/ausente = sem filtro);
 * - `activePlan=true|false`: com / sem plano com status `active` (ausente = sem filtro);
 * - `withoutGroup=true`: assinantes sem turma vinculada (ver `patientListQuerySchema`);
 * - `search`: mesma busca da lista de clientes;
 * - `columns=a,b`: colunas de `patientExportColumns` (ausente = todas, na ordem padrão).
 */
export const patientExportFilterSchema = z.object({
  ...patientProfileFilterSchema.shape,
  format: z.preprocess(
    emptyQueryToUndefined,
    z
      .enum(["csv", "xlsx"], "Formato inválido. Use csv ou xlsx.")
      .default("csv"),
  ),
  status: z.preprocess(emptyQueryToUndefined, patientStatusSchema.optional()),
  tags: z.preprocess(queryList, z.array(z.string().max(40)).max(50).optional()),
  birthdayMonth: queryBoolean,
  activePlan: queryBoolean,
  withoutGroup: queryBoolean,
  search: z.preprocess(
    emptyQueryToUndefined,
    z.string().trim().max(160).optional(),
  ),
  columns: z.preprocess(
    queryList,
    z
      .array(patientExportColumnSchema)
      .optional()
      .transform((value) =>
        value
          ? patientExportColumns.filter((column) => value.includes(column))
          : [...patientDefaultExportColumns],
      ),
  ),
});

/**
 * Plano de assinatura do cadastro guiado (`recurring`, `fixed_package` ou `custom`; `custom`
 * vem do modelo do catálogo do tipo "Plano pacote", vendido igual à ficha do cliente).
 */
const guidedSubscriptionPlanSchema = guidedPlanTermsSchema
  .extend({ kind: z.enum(["recurring", "fixed_package", "custom"]) })
  .refine(validPlanPeriod, planPeriodIssue)
  .refine(isRecurringChargeValid, {
    message: recurringSingleChargeIssue,
    path: ["installments"],
  })
  .refine(renewablePlanPeriod, autoRenewIssue)
  .refine(planPaymentRecurrenceChosen, planPaymentRecurrenceIssue)
  .refine(autoRenewPaymentPartsValid, autoRenewPaymentPartsIssue)
  .refine(
    (value) =>
      value.services.reduce((sum, item) => sum + item.totalValueInCents, 0) ===
      value.totalValueInCents,
    {
      message: "A soma dos serviços deve corresponder ao valor total.",
      path: ["totalValueInCents"],
    },
  );

/** Serviço avulso adicionado junto com os planos do cadastro guiado (plano `single`). */
const guidedAdditionalSingleSchema = guidedPlanTermsSchema
  .extend({ kind: z.literal("single") })
  .refine(
    (value) => isSingleSessionPlan(value.services),
    singlePlanServicesIssue,
  )
  .refine(validPlanPeriod, planPeriodIssue)
  .refine(renewablePlanPeriod, autoRenewIssue)
  .refine(planPaymentRecurrenceChosen, planPaymentRecurrenceIssue)
  .refine(autoRenewPaymentPartsValid, autoRenewPaymentPartsIssue)
  .refine(
    (value) =>
      value.services.reduce((sum, item) => sum + item.totalValueInCents, 0) ===
      value.totalValueInCents,
    {
      message: "A soma dos serviços deve corresponder ao valor total.",
      path: ["totalValueInCents"],
    },
  );

/**
 * Documento para o cliente assinar, emitido junto com o plano do cadastro guiado (mesmo
 * formato da contratação de plano): o link de assinatura sai ao concluir o cadastro.
 */
const guidedDocumentSchema = issuedDocumentFieldsSchema
  .omit({ patientId: true, supplierId: true, planId: true })
  .optional();

/** Sessões do avulso reservadas no cadastro guiado (mesmas regras da contratação de plano). */
const guidedAppointmentsSchema = z
  .array(appointmentInputSchema.omit({ patientId: true }))
  .max(120)
  .optional();

const guidedGroupIdSchema = z
  .uuid()
  .optional()
  .or(z.literal("").transform(() => undefined));

/**
 * Serviço com a turma escolhida cheia (TW3): o cliente vai para a Lista de espera do serviço,
 * sem plano, cobrança nem contrato. `groupId` é a turma desejada (fica nas observações).
 */
export const guidedWaitlistItemSchema = z.object({
  serviceId: z.uuid(),
  groupId: guidedGroupIdSchema,
});

const guidedWaitlistSchema = z.array(guidedWaitlistItemSchema).max(10);

/**
 * `POST /patients/guided`: cria o cliente já com o próximo passo, tudo ou nada.
 * - `none`: só o cadastro (igual a `POST /patients`);
 * - `demonstration`: atendimento experimental (`visitType: "trial"`) com serviço, profissional,
 *   sala e data/hora (mesmas regras de feriado e conflito da agenda);
 * - `plan`: plano `recurring` ou `fixed_package` e, opcionalmente, matrícula na turma `groupId`
 *   (precisa ser de um serviço incluído no plano; turma cheia = lista de espera). Em
 *   `additionalPlans` vão os demais planos do cliente, cada um com a sua turma opcional
 *   (a mesma turma não pode aparecer duas vezes), e os serviços avulsos (`kind: "single"`,
 *   sem turma) comprados junto;
 * - `single`: serviço avulso (plano `single`);
 * - cada plano pode levar o `document` para o cliente assinar e cada avulso, as sessões
 *   (`appointments`) reservadas na mesma operação, como na contratação de plano;
 * - `waitlist`: só a Lista de espera dos serviços cujas turmas escolhidas estão cheias (TW3).
 *   No passo `plan`, `waitlist` leva os serviços de turma cheia junto dos planos com vaga.
 *
 * `leadId` (LC1): o cadastro vem da conversão desse lead — na mesma operação o lead é marcado
 * como ganho e ligado ao cliente criado.
 */
const guidedLeadIdSchema = z.uuid().optional();

export const guidedPatientInputSchema = z.discriminatedUnion("next", [
  z.object({
    next: z.literal("none"),
    patient: patientInputSchema,
    leadId: guidedLeadIdSchema,
  }),
  z.object({
    next: z.literal("demonstration"),
    patient: patientInputSchema,
    leadId: guidedLeadIdSchema,
    appointment: leadAppointmentInputSchema.omit({ visitType: true }),
  }),
  z
    .object({
      next: z.literal("plan"),
      patient: patientInputSchema,
      leadId: guidedLeadIdSchema,
      plan: guidedSubscriptionPlanSchema,
      groupId: guidedGroupIdSchema,
      document: guidedDocumentSchema,
      additionalPlans: z
        .array(
          z.union([
            z.object({
              plan: guidedSubscriptionPlanSchema,
              groupId: guidedGroupIdSchema,
              document: guidedDocumentSchema,
              appointments: z.undefined().optional(),
            }),
            // Avulso não tem turma: `groupId` informado é recusado.
            z.object({
              plan: guidedAdditionalSingleSchema,
              groupId: z.undefined().optional(),
              document: guidedDocumentSchema,
              appointments: guidedAppointmentsSchema,
            }),
          ]),
        )
        .max(9)
        .optional(),
      waitlist: guidedWaitlistSchema.optional(),
    })
    .refine(
      (value) => {
        const groupIds = [
          value.groupId,
          ...(value.additionalPlans ?? []).map((item) => item.groupId),
        ].filter(Boolean);
        return new Set(groupIds).size === groupIds.length;
      },
      {
        message: "A mesma turma foi escolhida em mais de um plano.",
        path: ["additionalPlans"],
      },
    ),
  z.object({
    next: z.literal("waitlist"),
    patient: patientInputSchema,
    leadId: guidedLeadIdSchema,
    waitlist: guidedWaitlistSchema.min(
      1,
      "Informe o serviço da lista de espera.",
    ),
  }),
  z.object({
    next: z.literal("single"),
    patient: patientInputSchema,
    leadId: guidedLeadIdSchema,
    plan: guidedPlanTermsSchema
      .refine(
        (value) => isSingleSessionPlan(value.services),
        singlePlanServicesIssue,
      )
      .refine(validPlanPeriod, planPeriodIssue)
      .refine(renewablePlanPeriod, autoRenewIssue)
      .refine(planPaymentRecurrenceChosen, planPaymentRecurrenceIssue)
      .refine(autoRenewPaymentPartsValid, autoRenewPaymentPartsIssue)
      .refine(
        (value) =>
          value.services.reduce(
            (sum, item) => sum + item.totalValueInCents,
            0,
          ) === value.totalValueInCents,
        {
          message: "A soma dos serviços deve corresponder ao valor total.",
          path: ["totalValueInCents"],
        },
      ),
    document: guidedDocumentSchema,
    appointments: guidedAppointmentsSchema,
  }),
]);

/**
 * Query de `GET /patients`: `search` e `withoutGroup=true` (assinantes sem turma vinculada:
 * plano ativo que não é avulso e sem matrícula ativa em turma do serviço desse plano).
 */
export const patientListQuerySchema = z.object({
  ...patientProfileFilterSchema.shape,
  search: z.preprocess(
    emptyQueryToUndefined,
    z.string().trim().max(160).optional(),
  ),
  withoutGroup: queryBoolean,
});

/** Etapas padrão do funil, na ordem. A clínica pode renomear, incluir e remover etapas;
 * `won` (ganhos, só por conversão) e `lost` (perdidos, com motivo) são etapas de sistema. */
export const defaultLeadStageKeys = [
  "new_contact",
  "contacted",
  "evaluation",
  "proposal",
  "won",
  "lost",
] as const;
/** Chave da etapa: as padrão acima ou `stage_<código>` para as criadas pela clínica. */
export const leadStageSchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,39}$/, "Etapa do funil inválida.");

/** Faixas etárias do relatório de clientes (`unknown` = sem data de nascimento). */
export const clientAgeBandSchema = z.enum([
  "0-17",
  "18-29",
  "30-44",
  "45-59",
  "60+",
  "unknown",
]);

export const clientAgeBandLabels: Record<ClientAgeBand, string> = {
  "0-17": "0 a 17 anos",
  "18-29": "18 a 29 anos",
  "30-44": "30 a 44 anos",
  "45-59": "45 a 59 anos",
  "60+": "60 anos ou mais",
  unknown: "Sem data de nascimento",
};

/**
 * Opção "Outros" do mapeamento: a coluna sem campo correspondente vai para `extraFields` com o
 * título como chave. Pode ser escolhida em várias colunas (os demais campos, em uma só).
 */
export const PATIENT_IMPORT_EXTRA_FIELD = "extra";

/** Telefones que podem vir com o DDD numa coluna separada da planilha. */
export const patientImportPhoneFields = [
  "phone",
  "whatsapp",
  "emergencyContactPhone",
  "emergencyContactWhatsapp",
  "guardianPhone",
] as const;

/**
 * Dado do sistema que uma coluna da planilha pode preencher na importação. Os `*AreaCode` são o
 * DDD numa coluna própria, juntado ao número do telefone correspondente.
 */
export const patientImportFieldSchema = z.enum(
  [
    "fullName",
    "cpf",
    "phone",
    "whatsapp",
    "email",
    "birthDate",
    "tags",
    "notes",
    "emergencyContactName",
    "emergencyContactPhone",
    "emergencyContactWhatsapp",
    ...patientProfileSchema.keyof().options,
    "phoneAreaCode",
    "whatsappAreaCode",
    "emergencyContactPhoneAreaCode",
    "emergencyContactWhatsappAreaCode",
    "guardianPhoneAreaCode",
    PATIENT_IMPORT_EXTRA_FIELD,
  ],
  "Campo de importação desconhecido.",
);

export const patientImportFields = patientImportFieldSchema.options;

/**
 * Campos sem os quais o cliente não é cadastrado (marcados na tela de importação). O CPF e o
 * telefone podem faltar na planilha: o cliente entra com a etiqueta automática "Falta CPF" ou
 * "Falta telefone".
 */
export const patientImportRequiredFields = ["fullName"] as const;

/** Nome pt-BR de cada campo na tela de mapeamento das colunas. */
export const patientImportFieldLabels: Record<
  z.infer<typeof patientImportFieldSchema>,
  string
> = {
  fullName: "Nome",
  cpf: "CPF",
  phone: "Telefone",
  whatsapp: "WhatsApp",
  email: "E-mail",
  birthDate: "Nascimento",
  tags: "Etiquetas",
  notes: "Observações",
  emergencyContactName: "Contato de emergência",
  emergencyContactPhone: "Telefone de emergência",
  emergencyContactWhatsapp: "WhatsApp de emergência",
  ...patientProfileLabels,
  phoneAreaCode: "DDD do telefone",
  whatsappAreaCode: "DDD do WhatsApp",
  emergencyContactPhoneAreaCode: "DDD do telefone de emergência",
  emergencyContactWhatsappAreaCode: "DDD do WhatsApp de emergência",
  guardianPhoneAreaCode: "DDD do telefone do responsável",
  extra: EXTRA_FIELDS_LABEL,
};

/**
 * Arquivo de clientes enviado para prévia/importação: CSV ou XLSX em base64 (até 2 MB decodificado).
 * `mapping[i]` diz que dado do sistema a coluna `i` da planilha preenche (`null` = não importar);
 * ausente = colunas reconhecidas pelo título. Um campo não pode estar em duas colunas, exceto
 * "Outros" (`extra`).
 */
export const patientImportFileSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  contentBase64: z.string().min(1),
  mapping: z
    .array(patientImportFieldSchema.nullable())
    .max(200)
    .optional()
    .superRefine((mapping, context) => {
      const seen = new Set<string>();
      for (const field of mapping ?? []) {
        if (!field || field === PATIENT_IMPORT_EXTRA_FIELD) continue;
        if (seen.has(field)) {
          context.addIssue({
            code: "custom",
            message: `O campo ${patientImportFieldLabels[field]} foi escolhido em mais de uma coluna.`,
          });
          return;
        }
        seen.add(field);
      }
    }),
});

export const patientProfileValueLabels = {
  female: "Feminino",
  male: "Masculino",
  other: "Outro",
  undisclosed: "Prefere não informar",
} as const;

/**
 * Campos do cadastro comparados ao registrar a edição do cliente no Histórico
 * (`patients.updated`), com o rótulo exibido em cada mudança.
 */
export const patientAuditLabels: Record<string, AuditFieldLabel> = {
  fullName: "Nome",
  cpf: "CPF",
  email: "E-mail",
  phone: "Telefone",
  whatsapp: "WhatsApp",
  birthDate: "Data de nascimento",
  emergencyContactName: "Contato de emergência",
  emergencyContactPhone: "Telefone de emergência",
  emergencyContactWhatsapp: "WhatsApp de emergência",
  notes: "Observações",
  tags: "Etiquetas",
  ...patientProfileLabels,
  residenceType: {
    label: patientProfileLabels.residenceType,
    format: (value) =>
      patientResidenceTypeLabels[
        value as keyof typeof patientResidenceTypeLabels
      ] ?? null,
  },
  gender: {
    label: patientProfileLabels.gender,
    format: (value) =>
      patientProfileValueLabels[
        value as keyof typeof patientProfileValueLabels
      ] ?? null,
  },
  discount: {
    label: "Desconto",
    format: (value) =>
      patientDiscountDescription(
        patientDiscountSchema.safeParse(value).data ?? null,
      ),
  },
};
