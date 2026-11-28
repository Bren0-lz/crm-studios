import { z } from "zod";
import { emptyQueryToUndefined, queryBoolean } from "../common/model.js";
import { listPageSchema } from "../common/pagination.js";
import { matchesFinancialEntry } from "./entry-filters.js";
import type { CommissionEntry, Payable } from "./types.js";

/** Identificador (uuid na API; texto curto para não recusar ids de dados antigos). */
const id = z.string().trim().min(1).max(64);

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(emptyQueryToUndefined, schema.optional());

const validPeriod = {
  check: (filter: { from?: string | undefined; to?: string | undefined }) =>
    !filter.from || !filter.to || filter.to >= filter.from,
  issue: {
    path: ["to"],
    message: "A data final deve ser posterior à inicial.",
  },
};

/**
 * Filtros da lista paginada de contas a pagar (`GET /finance/payables/page` e
 * `GET /finance/payables/summary`). Parâmetros vazios são ignorados.
 * - `search`: busca rápida da lista (descrição, fornecedor, categoria ou centro de custo,
 *   sem diferenciar maiúsculas nem acentos);
 * - `entrySearch`: "Pesquisar lançamento" do modal "Filtros" (descrição e fornecedor);
 * - período (`dateField` + `from`/`to`), `status` (`overdue` = aberta vencida no dia da
 *   clínica), `categoryId`, `costCenterId`, `supplierId` e `paymentMethod`: os do modal;
 * - `allPaid=true`: todas as pagas; sem ele, as pagas ficam só as do mês corrente (a tela
 *   manda `true` com busca ou filtro ativos, ou depois de "Ver pagas de meses anteriores").
 */
const payablePageFields = z.object({
  search: optional(z.string().trim().max(200)),
  entrySearch: optional(z.string().trim().max(200)),
  dateField: z.preprocess(
    emptyQueryToUndefined,
    z
      .enum(["dueDate", "postedOn", "paidAt", "cashAvailableAt"])
      .default("dueDate"),
  ),
  from: optional(z.iso.date()),
  to: optional(z.iso.date()),
  status: optional(z.enum(["open", "paid", "cancelled", "overdue"])),
  categoryId: optional(id),
  costCenterId: optional(id),
  supplierId: optional(id),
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
  allPaid: queryBoolean,
});

export const payablePageFilterSchema = payablePageFields.refine(
  validPeriod.check,
  validPeriod.issue,
);
export type PayablePageFilter = z.infer<typeof payablePageFilterSchema>;

/** Query de `GET /finance/payables/page`: filtros + `offset`/`limit` (padrão 25). */
export const payablePageQuerySchema = payablePageFields
  .extend(listPageSchema.shape)
  .refine(validPeriod.check, validPeriod.issue);
export type PayablePageQuery = z.infer<typeof payablePageQuerySchema>;

/** Grupo da conta a pagar na lista, na ordem em atraso → a vencer → pagas → canceladas. */
export type PayableGroupKey = "overdue" | "upcoming" | "paid" | "cancelled";
export const payableGroupKeys: readonly PayableGroupKey[] = [
  "overdue",
  "upcoming",
  "paid",
  "cancelled",
];

/** Quantidade e soma (em centavos) de um conjunto de contas a pagar. */
export interface PayableTotal {
  count: number;
  totalInCents: number;
}

/**
 * `GET /finance/payables/summary`:
 * - `total`: contas a pagar da clínica (filiais da leitura), sem filtro nenhum (zero = lista
 *   vazia de verdade, "Nenhuma conta a pagar");
 * - `summary`: o resumo do topo, também sem filtros (em atraso, vence em 7 dias, total em
 *   aberto e pago no mês corrente);
 * - `groups`: com os filtros da lista, quantidade e soma de cada grupo (cabeçalhos dos grupos);
 * - `hiddenPaid`: com os filtros, quantas pagas de meses anteriores ficaram de fora (0 com
 *   `allPaid`).
 */
export interface PayableListSummary {
  total: number;
  summary: {
    overdue: PayableTotal;
    dueSoon: PayableTotal;
    open: PayableTotal;
    paidThisMonth: PayableTotal;
  };
  groups: Record<PayableGroupKey, PayableTotal>;
  hiddenPaid: number;
}

/** Grupo da conta (aberta vencida = em atraso). */
export function payableGroupKey(
  item: Pick<Payable, "status" | "overdue">,
): PayableGroupKey {
  if (item.status === "paid") return "paid";
  if (item.status === "cancelled") return "cancelled";
  return item.overdue ? "overdue" : "upcoming";
}

const fold = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").trim();

/** Busca rápida: descrição, fornecedor, categoria ou centro de custo. */
export function matchesPayableQuickSearch(
  item: Pick<
    Payable,
    "description" | "supplier" | "categoryName" | "costCenterName"
  >,
  search: string | undefined,
) {
  const term = fold(search ?? "");
  if (!term) return true;
  return [
    item.description,
    item.supplier,
    item.categoryName,
    item.costCenterName,
  ].some((text) => text && fold(text).includes(term));
}

const dateIn = (timezone: string) => (value: Date | string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(typeof value === "string" ? new Date(value) : value);

/** Mês (AAAA-MM) da baixa de uma conta paga no fuso da clínica; sem baixa, o do vencimento. */
export function payablePaidMonth(
  item: Pick<Payable, "paidAt" | "dueDate">,
  timezone = "America/Sao_Paulo",
) {
  return item.paidAt
    ? dateIn(timezone)(item.paidAt).slice(0, 7)
    : item.dueDate.slice(0, 7);
}

const total = (items: readonly Pick<Payable, "amountInCents">[]) => ({
  count: items.length,
  totalInCents: items.reduce((sum, item) => sum + item.amountInCents, 0),
});

/** Ordem da lista: grupo; abertas pelo vencimento, pagas/canceladas da mais recente. */
function comparePayables(a: Payable, b: Payable) {
  const rank = (item: Payable) =>
    payableGroupKeys.indexOf(payableGroupKey(item));
  const byGroup = rank(a) - rank(b);
  if (byGroup) return byGroup;
  const recent = (item: Payable) =>
    item.paidAt ?? `${item.dueDate}T00:00:00.000Z`;
  const byDate =
    a.status === "open"
      ? a.dueDate.localeCompare(b.dueDate)
      : recent(b).localeCompare(recent(a));
  return (
    byDate ||
    a.description.localeCompare(b.description, "pt-BR") ||
    a.id.localeCompare(b.id)
  );
}

/**
 * Versão em memória da lista paginada de contas a pagar (o MySQL faz o mesmo no SQL): filtra,
 * esconde as pagas de meses anteriores sem `allPaid`, ordena por grupo e devolve os itens e o
 * resumo. `overdue` vem calculado em cada conta.
 */
export function filterPayablePage(
  payables: readonly Payable[],
  filter: PayablePageFilter,
  timezone = "America/Sao_Paulo",
) {
  const today = dateIn(timezone)(new Date());
  const month = today.slice(0, 7);
  const filtered = payables.filter(
    (item) =>
      matchesPayableQuickSearch(item, filter.search) &&
      matchesFinancialEntry(
        item,
        {
          dateField: filter.dateField,
          from: filter.from,
          to: filter.to,
          status: filter.status,
          categoryId: filter.categoryId,
          costCenterId: filter.costCenterId,
          supplierId: filter.supplierId,
          paymentMethod: filter.paymentMethod,
          search: filter.entrySearch,
        },
        timezone,
      ),
  );
  const hidden = (item: Payable) =>
    !filter.allPaid &&
    item.status === "paid" &&
    payablePaidMonth(item, timezone) !== month;
  const items = filtered.filter((item) => !hidden(item)).sort(comparePayables);
  const limit = new Date(Date.parse(`${today}T12:00:00Z`) + 7 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const open = payables.filter((item) => item.status === "open");
  const summary: PayableListSummary = {
    total: payables.length,
    summary: {
      overdue: total(open.filter((item) => item.overdue)),
      dueSoon: total(
        open.filter((item) => !item.overdue && item.dueDate <= limit),
      ),
      open: total(open),
      paidThisMonth: total(
        payables.filter(
          (item) =>
            item.status === "paid" &&
            payablePaidMonth(item, timezone) === month,
        ),
      ),
    },
    groups: {
      overdue: total(
        items.filter((item) => payableGroupKey(item) === "overdue"),
      ),
      upcoming: total(
        items.filter((item) => payableGroupKey(item) === "upcoming"),
      ),
      paid: total(items.filter((item) => payableGroupKey(item) === "paid")),
      cancelled: total(
        items.filter((item) => payableGroupKey(item) === "cancelled"),
      ),
    },
    hiddenPaid: filtered.filter(hidden).length,
  };
  return { items, summary };
}

/**
 * Filtros de `GET /finance/commissions/page` (a tela não tem filtros; a API aceita):
 * `status` (`open`/`paid`), `professionalId` e `competence` (AAAA-MM).
 */
const commissionPageFields = z.object({
  status: optional(z.enum(["open", "paid"])),
  professionalId: optional(id),
  competence: optional(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)),
});
export const commissionPageFilterSchema = commissionPageFields;
export type CommissionPageFilter = z.infer<typeof commissionPageFilterSchema>;
export const commissionPageQuerySchema = commissionPageFields.extend(
  listPageSchema.shape,
);
export type CommissionPageQuery = z.infer<typeof commissionPageQuerySchema>;

/**
 * Comissão da lista paginada: `linkedExpense` quando uma despesa não cancelada a quita
 * ("Baixa pela despesa vinculada") e `hasAdjustments` quando já tem acerto de conciliação.
 */
export interface CommissionListItem extends CommissionEntry {
  linkedExpense?: boolean;
  hasAdjustments?: boolean;
}

/** Versão em memória: filtra e ordena por competência (mais recente), profissional e id. */
export function filterCommissionPage<T extends CommissionEntry>(
  commissions: readonly T[],
  filter: CommissionPageFilter,
) {
  return commissions
    .filter(
      (item) =>
        (!filter.status || item.status === filter.status) &&
        (!filter.professionalId ||
          item.professionalId === filter.professionalId) &&
        (!filter.competence || item.competence === filter.competence),
    )
    .sort(
      (a, b) =>
        b.competence.localeCompare(a.competence) ||
        a.professionalName.localeCompare(b.professionalName, "pt-BR") ||
        a.id.localeCompare(b.id),
    );
}

/** Marca nas comissões a despesa vinculada e os acertos (a partir das listas completas). */
export function withCommissionLinks(
  commissions: readonly CommissionEntry[],
  payables: readonly Pick<Payable, "commissionId" | "status">[],
  adjustments: readonly { commissionId: string }[],
): CommissionListItem[] {
  return commissions.map((item) => ({
    ...item,
    ...(payables.some(
      (payable) =>
        payable.commissionId === item.id && payable.status !== "cancelled",
    )
      ? { linkedExpense: true }
      : {}),
    ...(adjustments.some((entry) => entry.commissionId === item.id)
      ? { hasAdjustments: true }
      : {}),
  }));
}
