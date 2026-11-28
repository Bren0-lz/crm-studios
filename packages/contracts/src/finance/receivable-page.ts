import { z } from "zod";
import { emptyQueryToUndefined, queryBoolean } from "../common/model.js";
import { listPageSchema } from "../common/pagination.js";
import { planPaymentSummary } from "../plans/model.js";
import { matchesFinancialEntry } from "./entry-filters.js";
import type { Receivable } from "./types.js";

/** Situação da parcela nos chips da lista de contas a receber ("all" = todas). */
export const receivableSituationFilterSchema = z.enum([
  "all",
  "open",
  "overdue",
  "paid",
  "cancelled",
]);
export type ReceivableSituationFilter = z.infer<
  typeof receivableSituationFilterSchema
>;

/** Identificador (uuid na API; texto curto para não recusar ids de dados antigos). */
const id = z.string().trim().min(1).max(64);

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(emptyQueryToUndefined, schema.optional());

/**
 * Filtros da lista paginada de contas a receber (`GET /finance/receivables/page` e
 * `GET /finance/receivables/counts`). Parâmetros vazios são ignorados.
 * - `situation`: `open` (em aberto, no prazo), `overdue` (aberta vencida no dia da clínica),
 *   `paid`, `cancelled` ou `all` (padrão); a contagem ignora este campo;
 * - `unsignedOnly=true`: só parcelas pagas com recibo em vigor ainda não assinado;
 * - `search`: nome do cliente (sem diferenciar maiúsculas nem acentos);
 * - `patientId` / `planId`: parcelas de um cliente / de um plano vendido;
 * - período (`dateField` + `from`/`to`), origem (`source`, `planName`), `serviceId`,
 *   `costCenterId`, `paymentMethod` e `installments`: os mesmos do modal "Filtros"
 *   (`financialEntryFilterSchema`).
 */
const receivablePageFields = z.object({
  situation: z.preprocess(
    emptyQueryToUndefined,
    receivableSituationFilterSchema.default("all"),
  ),
  unsignedOnly: queryBoolean,
  search: optional(z.string().trim().max(160)),
  patientId: optional(id),
  planId: optional(id),
  dateField: z.preprocess(
    emptyQueryToUndefined,
    z
      .enum(["dueDate", "postedOn", "paidAt", "cashAvailableAt"])
      .default("dueDate"),
  ),
  from: optional(z.iso.date()),
  to: optional(z.iso.date()),
  source: optional(z.enum(["plan", "tab", "manual"])),
  planName: optional(z.string().max(120)),
  serviceId: optional(id),
  costCenterId: optional(id),
  paymentMethod: optional(
    z.enum([
      "pix",
      "card",
      "cash",
      "bank_transfer",
      "boleto",
      "other",
      "unspecified",
    ]),
  ),
  installments: optional(z.enum(["installments", "single"])),
});

const validPeriod = {
  check: (filter: { from?: string | undefined; to?: string | undefined }) =>
    !filter.from || !filter.to || filter.to >= filter.from,
  issue: {
    path: ["to"],
    message: "A data final deve ser posterior à inicial.",
  },
};

export const receivablePageFilterSchema = receivablePageFields.refine(
  validPeriod.check,
  validPeriod.issue,
);
export type ReceivablePageFilter = z.infer<typeof receivablePageFilterSchema>;

/** Query de `GET /finance/receivables/page`: filtros + `offset`/`limit` (padrão 25). */
export const receivablePageQuerySchema = receivablePageFields
  .extend(listPageSchema.shape)
  .refine(validPeriod.check, validPeriod.issue);
export type ReceivablePageQuery = z.infer<typeof receivablePageQuerySchema>;

/**
 * `GET /finance/receivables/counts`, com os mesmos filtros da lista:
 * - `total`: parcelas com o período, a origem e o cliente, antes da busca e dos chips (lista
 *   vazia de verdade = "Nenhuma conta a receber");
 * - `unsigned`: com a busca, quantas têm recibo não assinado (chip "Recibo não assinado");
 * - `situations`: com a busca e o recorte de recibo, quantas há em cada situação (a soma das
 *   situações é sempre igual a `all`).
 */
export interface ReceivableCounts {
  total: number;
  unsigned: number;
  situations: Record<ReceivableSituationFilter, number>;
}

/** Parcela paga com recibo em vigor ainda não assinado (RC4). */
export function hasUnsignedReceipt(
  item: Pick<Receivable, "status" | "receiptSignature">,
) {
  return (
    item.status === "paid" &&
    item.receiptSignature !== undefined &&
    item.receiptSignature.status !== "signed"
  );
}

/** Situação da parcela para os chips (vencida = aberta com vencimento antes de hoje). */
export function receivableSituationKey(
  item: Pick<Receivable, "status" | "overdue">,
): Exclude<ReceivableSituationFilter, "all"> {
  if (item.status === "paid" || item.status === "cancelled") return item.status;
  return item.overdue ? "overdue" : "open";
}

const fold = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").trim();

/** Período, origem, cliente e plano (o que vale antes da busca e dos chips). */
function matchesReceivableBase(
  item: Receivable,
  filter: ReceivablePageFilter,
  timezone: string,
) {
  if (filter.patientId && item.patientId !== filter.patientId) return false;
  if (filter.planId && item.planId !== filter.planId) return false;
  return matchesFinancialEntry(
    item,
    {
      dateField: filter.dateField,
      from: filter.from,
      to: filter.to,
      source: filter.source,
      planName: filter.planName,
      serviceId: filter.serviceId,
      costCenterId: filter.costCenterId,
      paymentMethod: filter.paymentMethod,
      installments: filter.installments,
    },
    timezone,
  );
}

const matchesSearch = (item: Receivable, search: string | undefined) =>
  !search?.trim() || fold(item.patientName).includes(fold(search));

/**
 * Versão em memória da lista paginada de contas a receber (o MySQL faz o mesmo no SQL):
 * filtra, ordena por vencimento, criação e id e devolve a página e as contagens.
 */
export function filterReceivablePage(
  receivables: readonly Receivable[],
  filter: ReceivablePageFilter,
  timezone = "America/Sao_Paulo",
) {
  const base = receivables.filter((item) =>
    matchesReceivableBase(item, filter, timezone),
  );
  const searched = base.filter((item) => matchesSearch(item, filter.search));
  const sliced = filter.unsignedOnly
    ? searched.filter(hasUnsignedReceipt)
    : searched;
  const situations: ReceivableCounts["situations"] = {
    all: sliced.length,
    open: 0,
    overdue: 0,
    paid: 0,
    cancelled: 0,
  };
  for (const item of sliced) situations[receivableSituationKey(item)] += 1;
  const items = sliced
    .filter(
      (item) =>
        filter.situation === "all" ||
        receivableSituationKey(item) === filter.situation,
    )
    .sort(
      (a, b) =>
        a.dueDate.localeCompare(b.dueDate) ||
        a.createdAt.localeCompare(b.createdAt) ||
        a.id.localeCompare(b.id),
    );
  const counts: ReceivableCounts = {
    total: base.length,
    unsigned: searched.filter(hasUnsignedReceipt).length,
    situations,
  };
  return { items, counts };
}

/**
 * Acrescenta às cobranças de plano da página quantas parcelas o plano tem e quantas estão
 * pagas (`planPaymentSummary`), a partir das parcelas desses planos (`planReceivables`).
 */
export function withPlanInstallments<T extends Receivable>(
  items: readonly T[],
  planReceivables: readonly Pick<
    Receivable,
    | "planId"
    | "status"
    | "amountInCents"
    | "overdue"
    | "installmentNumber"
    | "balanceOfInstallment"
    | "renegotiationId"
  >[],
): T[] {
  return items.map((item) => {
    if (!item.planId) return item;
    const summary = planPaymentSummary(
      planReceivables.filter((entry) => entry.planId === item.planId),
    );
    return summary
      ? {
          ...item,
          planInstallments: {
            installmentCount: summary.installmentCount,
            paidCount: summary.paidCount,
          },
        }
      : item;
  });
}
