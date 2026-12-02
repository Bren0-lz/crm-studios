import { z } from "zod";
import {
  patientTagCategoryColors,
  patientTagColorSchema,
  patientTagKey,
  patientTagNameSchema,
} from "./model.js";
import type { PatientTagCategory } from "./types.js";

/**
 * Etiqueta automática (QC7): cliente com parcela vencida e em aberto — mesma regra do motivo
 * `overdue_payment` dos Contatos sugeridos. Calculada na leitura; não é gravada nem editada à mão.
 */
export const OVERDUE_PAYMENT_TAG = "Pagamento atrasado";

/**
 * Etiqueta automática (B6-05): cliente sem CPF — em geral importado de planilha. Calculada na
 * leitura; sai sozinha quando o CPF é preenchido. Visível para todos os perfis.
 */
export const MISSING_CPF_TAG = "Falta CPF";

/**
 * Etiqueta automática: cliente importado pela planilha com CPF errado (dígitos não conferem).
 * Ele entra sem CPF e com esta etiqueta no lugar de "Falta CPF"; sai sozinha quando o CPF é
 * preenchido. Visível para todos os perfis.
 */
export const INVALID_CPF_TAG = "CPF inválido";

/**
 * Etiqueta automática: cliente sem telefone — só acontece na importação pela planilha (o
 * cadastro manual exige o telefone). Sai sozinha quando o telefone é preenchido. Visível para
 * todos os perfis.
 */
export const MISSING_PHONE_TAG = "Falta telefone";

/**
 * Etiqueta automática (CD3): cliente importado pela planilha sem WhatsApp ou sem contato de
 * emergência (nome e telefone). Sai sozinha quando os dois são preenchidos.
 */
export const INCOMPLETE_REGISTRATION_TAG = "Cadastro incompleto";

/**
 * Etiqueta automática (CD3), só informativa: cliente importado pela planilha sem e-mail. Sai
 * sozinha quando o e-mail é preenchido.
 */
export const MISSING_EMAIL_TAG = "Sem e-mail";

/** Etiquetas calculadas pela API (não aparecem em Configurações › Etiquetas). */
export const automaticPatientTagNames: readonly string[] = [
  OVERDUE_PAYMENT_TAG,
  MISSING_CPF_TAG,
  INVALID_CPF_TAG,
  MISSING_PHONE_TAG,
  INCOMPLETE_REGISTRATION_TAG,
  MISSING_EMAIL_TAG,
];

const automaticPatientTagCategories: Record<string, PatientTagCategory> = {
  [patientTagKey(OVERDUE_PAYMENT_TAG)]: "financial",
  [patientTagKey(MISSING_CPF_TAG)]: "status",
  [patientTagKey(INVALID_CPF_TAG)]: "status",
  [patientTagKey(MISSING_PHONE_TAG)]: "status",
  [patientTagKey(INCOMPLETE_REGISTRATION_TAG)]: "status",
  [patientTagKey(MISSING_EMAIL_TAG)]: "status",
};

/**
 * Chave estável de cada etiqueta automática (AT1). O nome padrão continua sendo a identidade
 * da etiqueta nos clientes, filtros e regras; a clínica só troca o nome exibido e a cor.
 */
export const automaticPatientTagKeySchema = z.enum([
  "overdue_payment",
  "missing_cpf",
  "invalid_cpf",
  "missing_phone",
  "incomplete_registration",
  "missing_email",
]);
export type AutomaticPatientTagKey = z.infer<
  typeof automaticPatientTagKeySchema
>;

/** Nome padrão, categoria e regra de cada etiqueta automática, na ordem de exibição. */
export const automaticPatientTagDefinitions: readonly {
  key: AutomaticPatientTagKey;
  defaultName: string;
  category: PatientTagCategory;
  description: string;
}[] = [
  {
    key: "overdue_payment",
    defaultName: OVERDUE_PAYMENT_TAG,
    category: "financial",
    description:
      "Cliente com parcela vencida e em aberto. Só aparece para quem vê o Financeiro.",
  },
  {
    key: "missing_cpf",
    defaultName: MISSING_CPF_TAG,
    category: "status",
    description: "Cliente sem CPF. Sai sozinha quando o CPF é preenchido.",
  },
  {
    key: "invalid_cpf",
    defaultName: INVALID_CPF_TAG,
    category: "status",
    description:
      "Cliente importado da planilha com CPF errado (entrou sem CPF). Sai sozinha quando o CPF correto é preenchido.",
  },
  {
    key: "missing_phone",
    defaultName: MISSING_PHONE_TAG,
    category: "status",
    description:
      "Cliente importado da planilha sem telefone. Sai sozinha quando o telefone é preenchido.",
  },
  {
    key: "incomplete_registration",
    defaultName: INCOMPLETE_REGISTRATION_TAG,
    category: "status",
    description:
      "Cliente importado da planilha sem WhatsApp ou sem contato de emergência. Sai sozinha quando os dois são preenchidos.",
  },
  {
    key: "missing_email",
    defaultName: MISSING_EMAIL_TAG,
    category: "status",
    description:
      "Cliente importado da planilha sem e-mail. Sai sozinha quando o e-mail é preenchido.",
  },
];

/** Etiqueta automática como a clínica a configurou (Configurações › Etiquetas). */
export interface AutomaticPatientTag {
  key: AutomaticPatientTagKey;
  /** Nome que identifica a etiqueta nos clientes (`patient.tags`) e nos filtros. */
  defaultName: string;
  /** Nome exibido (o padrão, se a clínica não trocou). */
  name: string;
  /** `#rrggbb` exibida (a da categoria, se a clínica não trocou). */
  color: string;
  defaultColor: string;
  category: PatientTagCategory;
  description: string;
  /** A clínica trocou o nome ou a cor. */
  customized: boolean;
}

/** Personalização gravada de uma etiqueta automática (`null` = padrão). */
export interface AutomaticPatientTagOverride {
  key: AutomaticPatientTagKey;
  name: string | null;
  color: string | null;
}

/** `PATCH /patient-tags/automatic/:key`: novo nome e/ou nova cor. */
export const automaticPatientTagUpdateSchema = z
  .object({
    name: patientTagNameSchema.optional(),
    color: patientTagColorSchema.optional(),
  })
  .refine((value) => value.name !== undefined || value.color !== undefined, {
    message: "Informe o novo nome ou a nova cor.",
  });
export type AutomaticPatientTagUpdate = z.infer<
  typeof automaticPatientTagUpdateSchema
>;

/** As etiquetas automáticas com a personalização da clínica aplicada sobre o padrão. */
export function resolveAutomaticPatientTags(
  overrides: readonly AutomaticPatientTagOverride[],
): AutomaticPatientTag[] {
  const byKey = new Map(overrides.map((item) => [item.key, item]));
  return automaticPatientTagDefinitions.map((definition) => {
    const saved = byKey.get(definition.key);
    const defaultColor = patientTagCategoryColors[definition.category];
    const name = saved?.name?.trim() || definition.defaultName;
    const color = saved?.color?.toLowerCase() || defaultColor;
    return {
      ...definition,
      name,
      color,
      defaultColor,
      customized: name !== definition.defaultName || color !== defaultColor,
    };
  });
}

/**
 * Personalização a gravar depois de `update` (o que não veio fica como estava). Nome ou cor
 * iguais ao padrão viram `null`, para a etiqueta acompanhar o padrão.
 */
export function nextAutomaticPatientTagOverride(
  key: AutomaticPatientTagKey,
  current: Pick<AutomaticPatientTagOverride, "name" | "color"> | undefined,
  update: AutomaticPatientTagUpdate,
): AutomaticPatientTagOverride {
  const definition = automaticPatientTagDefinitions.find(
    (item) => item.key === key,
  )!;
  const defaultColor = patientTagCategoryColors[definition.category];
  const name =
    update.name !== undefined ? update.name.trim() : (current?.name ?? null);
  const color =
    update.color !== undefined
      ? update.color.toLowerCase()
      : (current?.color ?? null);
  return {
    key,
    name: name && name !== definition.defaultName ? name : null,
    color: color && color !== defaultColor ? color : null,
  };
}

/**
 * Nome e cor exibidos de uma etiqueta: troca o nome padrão de uma automática pelo configurado
 * pela clínica; as demais passam como estão (`color` devolve `undefined`).
 */
export function automaticPatientTagDisplay(
  settings:
    | readonly Pick<AutomaticPatientTag, "defaultName" | "name" | "color">[]
    | null
    | undefined,
) {
  const byKey = new Map(
    (settings ?? []).map((tag) => [patientTagKey(tag.defaultName), tag]),
  );
  return {
    label: (name: string) => byKey.get(patientTagKey(name))?.name ?? name,
    color: (name: string) => byKey.get(patientTagKey(name))?.color,
  };
}

/** Categoria de uma etiqueta automática (define a cor exibida); `undefined` se não for automática. */
export function automaticPatientTagCategoryOf(
  name: string,
): PatientTagCategory | undefined {
  return automaticPatientTagCategories[patientTagKey(name)];
}

export function isAutomaticPatientTag(name: string): boolean {
  const key = patientTagKey(name);
  return automaticPatientTagNames.some((tag) => patientTagKey(tag) === key);
}

/** Tira as etiquetas automáticas de uma lista informada à mão (são ignoradas na gravação). */
export function withoutAutomaticPatientTags(tags: readonly string[]): string[] {
  return tags.filter((tag) => !isAutomaticPatientTag(tag));
}

/** Parcela vencida: em aberto e com vencimento antes de hoje (fuso da clínica). */
export function isOverdueReceivable(
  receivable: { status: string; dueDate: string },
  today: string,
): boolean {
  return receivable.status === "open" && receivable.dueDate < today;
}

/** Clientes com ao menos uma parcela vencida e em aberto. */
export function overduePatientIds(
  receivables: readonly {
    patientId?: string | null | undefined;
    status: string;
    dueDate: string;
  }[],
  today: string,
): string[] {
  const ids = new Set<string>();
  for (const receivable of receivables)
    if (receivable.patientId && isOverdueReceivable(receivable, today))
      ids.add(receivable.patientId);
  return [...ids];
}

/**
 * Cliente sem CPF que precisa dele. O cliente mesclado em outro perde o CPF na mescla e não
 * entra na regra.
 */
export function needsCpf(patient: {
  cpf?: string | null | undefined;
  mergedIntoPatientId?: string | null | undefined;
}): boolean {
  return !patient.cpf?.trim() && !patient.mergedIntoPatientId;
}

/** Sem CPF porque o da planilha estava errado: "CPF inválido" no lugar de "Falta CPF". */
export function hasInvalidImportedCpf(patient: {
  cpf?: string | null | undefined;
  mergedIntoPatientId?: string | null | undefined;
  importedInvalidCpf?: string | null | undefined;
}): boolean {
  return needsCpf(patient) && Boolean(patient.importedInvalidCpf?.trim());
}

/**
 * Cliente com telefone vazio (importado da planilha sem ele) e não mesclado em outro. Objeto sem
 * o campo `phone` (resumo que não traz o contato) não entra na regra.
 */
export function needsPhone(patient: {
  phone?: string | null | undefined;
  mergedIntoPatientId?: string | null | undefined;
}): boolean {
  return (
    typeof patient.phone === "string" &&
    !patient.phone.trim() &&
    !patient.mergedIntoPatientId
  );
}

/** Contato que a importação aceita vazio (CD3). */
export interface ImportedContactFields {
  whatsapp?: string | null | undefined;
  emergencyContactName?: string | null | undefined;
  emergencyContactPhone?: string | null | undefined;
  emergencyContactWhatsapp?: string | null | undefined;
  email?: string | null | undefined;
}

/** Sem WhatsApp ou sem contato de emergência (nome e telefone ou WhatsApp). */
export function lacksRequiredContact(patient: ImportedContactFields): boolean {
  return (
    !patient.whatsapp?.trim() ||
    !patient.emergencyContactName?.trim() ||
    !(
      patient.emergencyContactPhone?.trim() ||
      patient.emergencyContactWhatsapp?.trim()
    )
  );
}

/** Sem e-mail. */
export function lacksEmail(patient: ImportedContactFields): boolean {
  return !patient.email?.trim();
}

/** Cliente importado pela planilha (CD3) e não mesclado em outro. */
function isImportedPatient(patient: {
  importedAt?: string | null | undefined;
  mergedIntoPatientId?: string | null | undefined;
}): boolean {
  return Boolean(patient.importedAt) && !patient.mergedIntoPatientId;
}

/**
 * Cadastro incompleto (CD3): cliente importado, não mesclado, sem WhatsApp ou sem contato de
 * emergência. Cadastro manual (sem `importedAt`) nunca entra na regra.
 */
export function needsCompleteRegistration(
  patient: ImportedContactFields & {
    importedAt?: string | null | undefined;
    mergedIntoPatientId?: string | null | undefined;
  },
): boolean {
  return isImportedPatient(patient) && lacksRequiredContact(patient);
}

/** Sem e-mail (CD3): cliente importado, não mesclado, sem e-mail. */
export function needsEmail(
  patient: ImportedContactFields & {
    importedAt?: string | null | undefined;
    mergedIntoPatientId?: string | null | undefined;
  },
): boolean {
  return isImportedPatient(patient) && lacksEmail(patient);
}

/** Cliente ao qual as etiquetas automáticas se aplicam. */
export interface AutomaticTagSubject extends ImportedContactFields {
  id: string;
  tags: string[];
  cpf?: string | null | undefined;
  phone?: string | null | undefined;
  mergedIntoPatientId?: string | null | undefined;
  importedAt?: string | null | undefined;
  importedInvalidCpf?: string | null | undefined;
}

/**
 * Aplica as etiquetas automáticas ao cliente: descarta qualquer cópia gravada, acrescenta
 * "Pagamento atrasado" quando o cliente está em `overdueIds` (`null` = quem consulta não vê o
 * Financeiro), "Falta CPF" quando o cadastro não tem CPF ("CPF inválido" se o da planilha estava
 * errado), "Falta telefone" quando não tem telefone e, só para clientes importados pela
 * planilha, "Cadastro incompleto" e "Sem e-mail" (CD3).
 */
export function withAutomaticPatientTags<T extends AutomaticTagSubject>(
  patient: T,
  overdueIds: ReadonlySet<string> | null,
): T {
  const tags = withoutAutomaticPatientTags(patient.tags);
  if (overdueIds?.has(patient.id)) tags.push(OVERDUE_PAYMENT_TAG);
  if (hasInvalidImportedCpf(patient)) tags.push(INVALID_CPF_TAG);
  else if (needsCpf(patient)) tags.push(MISSING_CPF_TAG);
  if (needsPhone(patient)) tags.push(MISSING_PHONE_TAG);
  if (needsCompleteRegistration(patient))
    tags.push(INCOMPLETE_REGISTRATION_TAG);
  if (needsEmail(patient)) tags.push(MISSING_EMAIL_TAG);
  return { ...patient, tags };
}
