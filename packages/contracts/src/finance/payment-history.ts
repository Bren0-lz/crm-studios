import { receivableDisplayInstallment } from "../plans/model.js";
import type { Receivable } from "./types.js";

const monthAbbreviations = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
] as const;

/** Situação da cobrança no texto: vencida = aberta com vencimento antes de hoje. */
function paymentHistoryStatus(item: Pick<Receivable, "status" | "overdue">) {
  if (item.status === "paid") return "Paga";
  return item.overdue ? "Vencida" : "Em aberto";
}

/** "R$ 1.234,56" com espaço comum (o WhatsApp não precisa do espaço inseparável). */
function money(cents: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
    .format(cents / 100)
    .replace(/\u00a0/g, " ");
}

/** "01/out"; o ano entra só quando não é o de referência ("01/out/2025"). */
function dueLabel(isoDate: string, referenceYear: string) {
  const [year, month, day] = isoDate.split("-");
  const label = `${day}/${monthAbbreviations[Number(month) - 1] ?? month}`;
  return year === referenceYear ? label : `${label}/${year}`;
}

/**
 * Descrição da cobrança; parcelada sem o número na descrição ganha " · 2/3" (o saldo de baixa
 * parcial mostra a parcela de origem, como no resto do sistema).
 */
function descriptionLabel(
  item: Pick<
    Receivable,
    | "description"
    | "installmentNumber"
    | "installmentCount"
    | "balanceOfInstallment"
  >,
) {
  const description = item.description.trim();
  if (item.installmentCount <= 1) return description;
  const installment = `${receivableDisplayInstallment(item)}/${item.installmentCount}`;
  return description.includes(installment)
    ? description
    : `${description} · ${installment}`;
}

/**
 * Histórico de pagamentos do cliente pronto para colar no WhatsApp (EN12):
 *
 * ```
 * *Helena Almeida*
 * • Pilates 2x · 1/3 — R$ 160,00 — vence 05/set — Paga
 * • Pilates 2x · 2/3 — R$ 160,00 — vence 05/out — Vencida
 * • Pilates 2x · 3/3 — R$ 160,00 — vence 05/nov — Em aberto
 * *Total em atraso: R$ 160,00*
 * ```
 *
 * As cobranças saem na ordem recebida; canceladas ficam fora. O total em atraso soma só as
 * vencidas e sempre aparece (R$ 0,00 quando não há atraso). `today` (AAAA-MM-DD) define o
 * ano de referência das datas: vencimento de outro ano mostra o ano ("05/out/2025").
 */
export function formatPaymentHistoryForWhatsApp(
  patient: { fullName: string },
  receivables: readonly Pick<
    Receivable,
    | "description"
    | "installmentNumber"
    | "installmentCount"
    | "balanceOfInstallment"
    | "amountInCents"
    | "dueDate"
    | "status"
    | "overdue"
  >[],
  options: { today?: string } = {},
): string {
  const referenceYear = (
    options.today ?? new Date().toISOString().slice(0, 10)
  ).slice(0, 4);
  const active = receivables.filter((item) => item.status !== "cancelled");
  const overdueInCents = active
    .filter((item) => item.status === "open" && item.overdue)
    .reduce((sum, item) => sum + item.amountInCents, 0);
  return [
    `*${patient.fullName.trim()}*`,
    ...active.map(
      (item) =>
        `• ${descriptionLabel(item)} — ${money(item.amountInCents)} — vence ${dueLabel(item.dueDate, referenceYear)} — ${paymentHistoryStatus(item)}`,
    ),
    `*Total em atraso: ${money(overdueInCents)}*`,
  ].join("\n");
}
