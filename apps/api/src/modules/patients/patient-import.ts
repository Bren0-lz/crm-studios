import {
  EXTRA_FIELD_VALUE_MAX,
  EXTRA_FIELDS_MAX_KEYS,
  PATIENT_IMPORT_EXTRA_FIELD,
  extraFieldsFromRow,
  isValidCpf,
  patientImportFieldLabels,
  patientImportPhoneFields,
  patientImportInputSchema,
  patientProfileLabels,
  patientProfileValueLabels,
  patientResidenceTypeLabels,
  resolvePatientTags,
  withoutAutomaticPatientTags,
  type Patient,
  type PatientImportAnalysis,
  type PatientImportColumn,
  type PatientImportDuplicate,
  type PatientImportField,
  type PatientImportRow,
  type PatientImportInput,
  type PatientTag,
} from "@crm/contracts";
import {
  decodeCsvText,
  parseCsv,
  readXlsxRows,
} from "../../infrastructure/spreadsheet.js";
import {
  isBlankImportRow as isBlankRow,
  normalizeImportHeader as normalizeHeader,
  readImportSheet,
} from "../../infrastructure/import-sheet.js";
export { decodeCsvText, parseCsv, readXlsxRows };

type PhoneField = (typeof patientImportPhoneFields)[number];
/** Campos com valor próprio (os `*AreaCode` só completam o telefone; "Outros" vai à parte). */
type ImportField = Exclude<
  PatientImportField,
  `${PhoneField}AreaCode` | typeof PATIENT_IMPORT_EXTRA_FIELD
>;

/** Cabeçalhos aceitos, já normalizados (minúsculas, sem acentos, só letras e números). */
const profileHeaderSynonyms = Object.fromEntries(
  Object.entries(patientProfileLabels).map(([key, label]) => [
    key,
    [normalizeHeader(key), normalizeHeader(label)],
  ]),
);
const headerSynonyms: Partial<Record<ImportField, readonly string[]>> = {
  ...profileHeaderSynonyms,
  fullName: [
    "nome",
    "nomecompleto",
    "cliente",
    "nomedocliente",
    "nomecliente",
    "paciente",
    "nomedopaciente",
  ],
  cpf: ["cpf", "cpfdocliente"],
  phone: [
    "telefone",
    "celular",
    "fone",
    "tel",
    "telefonecelular",
    "telefoneprincipal",
  ],
  whatsapp: ["whatsapp", "whats", "wpp", "zap"],
  email: ["email", "correioeletronico"],
  birthDate: [
    "nascimento",
    "datadenascimento",
    "datanascimento",
    "dtnascimento",
    "aniversario",
  ],
  tags: ["etiquetas", "etiqueta", "tags", "tag"],
  notes: ["observacoes", "observacao", "obs", "notas", "anotacoes"],
  emergencyContactName: ["contatodeemergencia", "contatoemergencia"],
  emergencyContactPhone: ["telefonedeemergencia", "telefoneemergencia"],
  emergencyContactWhatsapp: [
    "whatsappdeemergencia",
    "whatsappemergencia",
    "whatsdeemergencia",
  ],
};

const fieldLabels: Record<ImportField, string> = {
  ...patientProfileLabels,
  fullName: "nome",
  cpf: "CPF",
  phone: "telefone",
  whatsapp: "WhatsApp",
  email: "e-mail",
  birthDate: "data de nascimento",
  tags: "etiquetas",
  notes: "observações",
  emergencyContactName: "contato de emergência",
  emergencyContactPhone: "telefone de emergência",
  emergencyContactWhatsapp: "WhatsApp de emergência",
};

function validDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Ano com dois dígitos ("05/03/90"): até o ano atual vira 20aa, depois dele 19aa
 * (em 2026, "05" é 2005 e "90" é 1990).
 */
function fullYear(digits: string, today = new Date()): number {
  const year = Number(digits);
  if (digits.length !== 2) return year;
  return year <= today.getUTCFullYear() % 100 ? 2000 + year : 1900 + year;
}

/** Aceita dd/mm/aaaa, dd/mm/aa ou aaaa-mm-dd; devolve aaaa-mm-dd ou null se inválida. */
function parseBirthDate(value: string): string | null {
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/.exec(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  let year: number;
  let month: number;
  let day: number;
  if (br) {
    [day, month, year] = [Number(br[1]), Number(br[2]), fullYear(br[3]!)];
  } else if (iso) {
    [year, month, day] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  } else {
    return null;
  }
  if (!validDate(year, month, day)) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function issueMessage(field: ImportField): string {
  switch (field) {
    default:
      return `${fieldLabels[field]} inválido.`;
    case "fullName":
      return "nome deve ter entre 3 e 160 caracteres.";
    case "cpf":
      return "CPF inválido (use 11 dígitos, com ou sem pontuação).";
    case "phone":
      return "telefone deve ter DDD (10 ou 11 dígitos).";
    case "whatsapp":
      return "WhatsApp deve ter DDD (10 ou 11 dígitos).";
    case "emergencyContactPhone":
      return "telefone de emergência deve ter DDD (10 ou 11 dígitos).";
    case "emergencyContactWhatsapp":
      return "WhatsApp de emergência deve ter DDD (10 ou 11 dígitos).";
    case "email":
      return "e-mail inválido.";
    case "birthDate":
      return "data de nascimento inválida (use dd/mm/aaaa).";
    case "tags":
      return "etiquetas: no máximo 20, cada uma com até 40 caracteres.";
    case "notes":
      return "observações devem ter no máximo 2000 caracteres.";
  }
}

function digitsOnly(value: string | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

/**
 * Telefone com o código do Brasil ("+55 11 98765-4321"): tira o 55 do começo. Com 12 ou 13
 * dígitos o número nunca é válido como está, então não há como confundir com o DDD 55.
 */
function withoutCountryCode(text: string): string {
  const digits = digitsOnly(text);
  return /^55\d{10,11}$/.test(digits) ? digits.slice(2) : text;
}

/**
 * CPF que o Excel guardou como número perde os zeros da frente ("01234567890" vira
 * "1234567890"): só dígitos, com 9 ou 10, são completados com zeros à esquerda.
 */
function withLeadingZeros(cpf: string): string {
  return /^\d{9,10}$/.test(cpf) ? cpf.padStart(11, "0") : cpf;
}

function emptyAnalysis(
  error: string,
  columns: PatientImportColumn[] = [],
  mapping: (PatientImportField | null)[] = [],
): PatientImportAnalysis {
  return {
    columns,
    mapping,
    rows: [],
    errors: [error],
    totals: { valid: 0, error: 0, duplicate: 0 },
  };
}

/**
 * Reconhece as colunas pelo título (sem diferenciar maiúsculas, acentos e pontuação):
 * `mapping[i]` é o campo da coluna `i` ou `null`. "DDD (Telefone)", como na planilha exportada,
 * vira o DDD separado do telefone correspondente. Cada campo fica com a primeira coluna que o usa.
 */
export function detectPatientImportMapping(
  header: readonly string[],
): (PatientImportField | null)[] {
  const used = new Set<PatientImportField>();
  return header.map((title) => {
    const normalized = normalizeHeader(title);
    const ddd = normalized.startsWith("ddd") ? normalized.slice(3) : undefined;
    for (const [field, synonyms] of Object.entries(headerSynonyms) as [
      ImportField,
      readonly string[],
    ][]) {
      const candidate: PatientImportField | undefined = synonyms.includes(
        normalized,
      )
        ? field
        : ddd &&
            synonyms.includes(ddd) &&
            (patientImportPhoneFields as readonly string[]).includes(field)
          ? (`${field as PhoneField}AreaCode` as const)
          : undefined;
      if (candidate && !used.has(candidate)) {
        used.add(candidate);
        return candidate;
      }
    }
    return null;
  });
}

/**
 * Analisa as linhas lidas de CSV/XLSX: a primeira linha não vazia é o cabeçalho. `mapping` diz o
 * campo de cada coluna (ausente = reconhecido pelo título, ver `detectPatientImportMapping`).
 * Cada linha vira `valid`, `error` (com mensagens em pt-BR) ou `duplicate` (CPF, telefone ou
 * WhatsApp já na base ou em uma linha válida anterior do arquivo). Com `configuredTags`, etiqueta fora da lista é
 * erro da linha e as aceitas passam a usar a grafia configurada (sem diferenciar maiúsculas/acentos).
 */
export function validatePatientImport(
  rows: readonly (readonly string[])[],
  existingPatients: readonly Patient[],
  configuredTags?: readonly Pick<PatientTag, "name">[],
  mapping?: readonly (PatientImportField | null)[],
): PatientImportAnalysis {
  const sheet = readImportSheet(rows);
  if (!sheet)
    return emptyAnalysis(
      "O arquivo está vazio. Inclua um cabeçalho com a coluna nome (e, se tiver, telefone).",
    );
  const { headerIndex, titles, columns: columnInfo } = sheet;
  const appliedMapping = mapping
    ? titles.map((_, index) => mapping[index] ?? null)
    : detectPatientImportMapping(titles);

  const columns = new Map<ImportField, number>();
  // A planilha exportada separa o telefone em "DDD (Telefone)" + "Telefone".
  const dddColumns = new Map<ImportField, number>();
  // "Outros": várias colunas, cada uma vira `{ título: valor }` em `extraFields`.
  const extraColumns: number[] = [];
  appliedMapping.forEach((field, index) => {
    if (!field) return;
    if (field === PATIENT_IMPORT_EXTRA_FIELD) extraColumns.push(index);
    else if (field.endsWith("AreaCode"))
      dddColumns.set(field.slice(0, -"AreaCode".length) as PhoneField, index);
    else columns.set(field as ImportField, index);
  });
  // Só o nome é obrigatório: sem coluna de telefone, os clientes entram com "Falta telefone".
  if (!columns.has("fullName")) {
    return emptyAnalysis(
      `Escolha a coluna de ${patientImportFieldLabels.fullName.toLowerCase()} da planilha.`,
      columnInfo,
      appliedMapping,
    );
  }

  const existingByCpf = new Map<string, Patient>();
  const existingByPhone = new Map<string, Patient>();
  const existingByWhatsapp = new Map<string, Patient>();
  for (const patient of existingPatients) {
    const cpf = digitsOnly(patient.cpf);
    if (cpf) existingByCpf.set(cpf, patient);
    const phone = digitsOnly(patient.phone);
    if (phone) existingByPhone.set(phone, patient);
    const whatsapp = digitsOnly(patient.whatsapp);
    if (whatsapp && !existingByWhatsapp.has(whatsapp))
      existingByWhatsapp.set(whatsapp, patient);
  }
  const fileByCpf = new Map<string, number>();
  const fileByPhone = new Map<string, number>();
  const fileByWhatsapp = new Map<string, number>();

  const result: PatientImportRow[] = [];
  for (let index = headerIndex + 1; index < rows.length; index += 1) {
    const row = rows[index] ?? [];
    if (isBlankRow(row)) continue;
    const line = index + 1;
    const value = (field: ImportField): string => {
      const column = columns.get(field);
      const text = column === undefined ? "" : (row[column] ?? "").trim();
      const dddColumn = dddColumns.get(field);
      const ddd = digitsOnly(dddColumn === undefined ? "" : row[dddColumn]);
      if (ddd.length === 2 && /^\d{8,9}$/.test(digitsOnly(text)))
        return ddd + digitsOnly(text);
      if (field === "cpf") return withLeadingZeros(text);
      return (patientImportPhoneFields as readonly string[]).includes(field)
        ? withoutCountryCode(text)
        : text;
    };

    const fullName = value("fullName");
    const phone = value("phone");
    const errors: string[] = [];
    const raw: Record<string, unknown> = { fullName, phone };
    for (const field of [
      "cpf",
      "whatsapp",
      "email",
      "notes",
      "emergencyContactName",
      "emergencyContactPhone",
      "emergencyContactWhatsapp",
    ] as const) {
      const text = value(field);
      if (text) raw[field] = text;
    }
    const birth = value("birthDate");
    if (birth) {
      const parsed = parseBirthDate(birth);
      if (parsed) raw.birthDate = parsed;
      else errors.push(`Linha ${line}: ${issueMessage("birthDate")}`);
    }
    raw.tags = value("tags")
      .split(",")
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);

    for (const key of Object.keys(
      patientProfileLabels,
    ) as (keyof typeof patientProfileLabels)[]) {
      const text = value(key);
      if (!text) continue;
      if (key === "interests")
        raw[key] = text
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);
      else if (key === "imageConsent")
        raw[key] = /^(sim|true|1)$/i.test(text)
          ? true
          : /^(não|nao|false|0)$/i.test(text)
            ? false
            : text;
      else if (key === "gender")
        raw[key] =
          Object.entries(patientProfileValueLabels).find(
            ([, label]) => normalizeHeader(label) === normalizeHeader(text),
          )?.[0] ?? text;
      else if (key === "residenceType")
        raw[key] =
          Object.entries(patientResidenceTypeLabels).find(
            ([, label]) => normalizeHeader(label) === normalizeHeader(text),
          )?.[0] ?? text;
      else if (key === "clientSince") raw[key] = parseBirthDate(text) ?? text;
      else raw[key] = text;
    }
    const extraFields = extraFieldsFromRow(titles, extraColumns, row);
    if (extraFields) raw.extraFields = extraFields;
    // Telefone pode faltar: o cliente entra com a etiqueta "Falta telefone".
    // CPF pode faltar na planilha (B6-05): o cliente entra com a etiqueta "Falta CPF". CPF
    // errado não barra a linha: o cliente entra sem CPF e com a etiqueta "CPF inválido".
    if (typeof raw.cpf === "string" && !isValidCpf(raw.cpf)) {
      if (digitsOnly(raw.cpf)) raw.invalidCpf = raw.cpf.slice(0, 40);
      delete raw.cpf;
    }
    const parsed = patientImportInputSchema.safeParse(raw);
    if (!parsed.success) {
      const fields = new Set<ImportField>();
      let extraInvalid = false;
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "extraFields") extraInvalid = true;
        else if (typeof field === "string" && field in fieldLabels)
          fields.add(field as ImportField);
      }
      if (extraInvalid)
        errors.push(
          `Linha ${line}: "${patientImportFieldLabels[PATIENT_IMPORT_EXTRA_FIELD]}" aceita até ${EXTRA_FIELDS_MAX_KEYS} colunas, cada valor com até ${EXTRA_FIELD_VALUE_MAX} caracteres.`,
        );
      for (const field of fields)
        errors.push(`Linha ${line}: ${issueMessage(field)}`);
    }
    if (parsed.success && configuredTags) {
      // Etiqueta automática ("Pagamento atrasado") vinda da planilha é ignorada.
      const { tags, unknown } = resolvePatientTags(
        withoutAutomaticPatientTags(parsed.data.tags),
        configuredTags,
      );
      if (unknown.length > 0)
        errors.push(
          `Linha ${line}: ${unknown.length === 1 ? "etiqueta não configurada" : "etiquetas não configuradas"}: ${unknown.join(", ")}.`,
        );
      else parsed.data.tags = tags;
    }
    if (!parsed.success || errors.length > 0) {
      result.push({ line, status: "error", fullName, phone, errors });
      continue;
    }

    const input: PatientImportInput = parsed.data;
    const cpfKey = digitsOnly(input.cpf);
    const phoneKey = digitsOnly(input.phone);
    const whatsappKey = digitsOnly(input.whatsapp);
    let duplicateOf: PatientImportDuplicate | undefined;
    const existingCpf = cpfKey ? existingByCpf.get(cpfKey) : undefined;
    // Sem telefone (entra com "Falta telefone"): a duplicidade fica só pelo CPF.
    const existingPhone = phoneKey ? existingByPhone.get(phoneKey) : undefined;
    const fileCpf = cpfKey ? fileByCpf.get(cpfKey) : undefined;
    const filePhone = phoneKey ? fileByPhone.get(phoneKey) : undefined;
    // Linha sem WhatsApp não é duplicada por WhatsApp.
    const existingWhatsapp = whatsappKey
      ? existingByWhatsapp.get(whatsappKey)
      : undefined;
    const fileWhatsapp = whatsappKey
      ? fileByWhatsapp.get(whatsappKey)
      : undefined;
    if (existingCpf) {
      duplicateOf = {
        kind: "existing",
        field: "cpf",
        patientId: existingCpf.id,
        fullName: existingCpf.fullName,
      };
    } else if (existingPhone) {
      duplicateOf = {
        kind: "existing",
        field: "phone",
        patientId: existingPhone.id,
        fullName: existingPhone.fullName,
      };
    } else if (existingWhatsapp) {
      duplicateOf = {
        kind: "existing",
        field: "whatsapp",
        patientId: existingWhatsapp.id,
        fullName: existingWhatsapp.fullName,
      };
    } else if (fileCpf !== undefined) {
      duplicateOf = { kind: "row", field: "cpf", line: fileCpf };
    } else if (filePhone !== undefined) {
      duplicateOf = { kind: "row", field: "phone", line: filePhone };
    } else if (fileWhatsapp !== undefined) {
      duplicateOf = { kind: "row", field: "whatsapp", line: fileWhatsapp };
    }

    if (duplicateOf) {
      result.push({
        line,
        status: "duplicate",
        fullName,
        phone,
        input,
        duplicateOf,
      });
      continue;
    }
    if (cpfKey) fileByCpf.set(cpfKey, line);
    if (phoneKey) fileByPhone.set(phoneKey, line);
    if (whatsappKey) fileByWhatsapp.set(whatsappKey, line);
    result.push({ line, status: "valid", fullName, phone, input });
  }

  const totals = { valid: 0, error: 0, duplicate: 0 };
  for (const row of result) totals[row.status] += 1;
  return {
    columns: columnInfo,
    mapping: appliedMapping,
    rows: result,
    errors: [],
    totals,
  };
}
