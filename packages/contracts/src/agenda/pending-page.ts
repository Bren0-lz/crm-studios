import { z } from "zod";
import { emptyQueryToUndefined } from "../common/model.js";
import { listPageSchema } from "../common/pagination.js";
import type { Appointment } from "./types.js";

const id = z.string().trim().min(1).max(64);
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(emptyQueryToUndefined, schema.optional());

/**
 * Filtros da lista paginada de atendimentos a finalizar
 * (`GET /appointments/pending-finalization/page`). Parâmetros vazios são ignorados.
 * - `search`: nome do cliente (sem diferenciar maiúsculas nem acentos);
 * - `professionalId`, `serviceId`, `status` (agendado ou confirmado);
 * - `from`/`to`: dia do início do atendimento no fuso da clínica.
 */
export const pendingFinalizationFilterSchema = z
  .object({
    search: optional(z.string().trim().max(160)),
    professionalId: optional(id),
    serviceId: optional(id),
    status: optional(z.enum(["scheduled", "confirmed"])),
    from: optional(z.iso.date()),
    to: optional(z.iso.date()),
  })
  .refine((filter) => !filter.from || !filter.to || filter.to >= filter.from, {
    path: ["to"],
    message: "A data final deve ser posterior à inicial.",
  });
export type PendingFinalizationFilter = z.infer<
  typeof pendingFinalizationFilterSchema
>;

export const pendingFinalizationPageQuerySchema = z.intersection(
  pendingFinalizationFilterSchema,
  listPageSchema,
);
export type PendingFinalizationPageQuery = z.infer<
  typeof pendingFinalizationPageQuerySchema
>;

/** Total sem filtros e opções dos filtros (`GET /appointments/pending-finalization/options`). */
export interface PendingFinalizationOptions {
  total: number;
  professionals: { id: string; name: string }[];
  services: { id: string; name: string }[];
}

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();

const dayOf = (instant: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(instant));

/**
 * Versão em memória dos filtros da lista a finalizar (o MySQL faz o mesmo no SQL). Recebe os
 * atendimentos já pendentes, na ordem da lista (início, id).
 */
export function filterPendingFinalization(
  items: readonly Appointment[],
  filter: PendingFinalizationFilter,
  timeZone = "America/Sao_Paulo",
) {
  const term = filter.search ? fold(filter.search) : "";
  return items.filter((item) => {
    if (term && !fold(item.patientName).includes(term)) return false;
    if (filter.professionalId && item.professionalId !== filter.professionalId)
      return false;
    if (filter.serviceId && item.serviceId !== filter.serviceId) return false;
    if (filter.status && item.status !== filter.status) return false;
    if (filter.from || filter.to) {
      const day = dayOf(item.startsAt, timeZone);
      if (filter.from && day < filter.from) return false;
      if (filter.to && day > filter.to) return false;
    }
    return true;
  });
}

/** Opções dos filtros (id → nome, em ordem alfabética) e total, a partir dos pendentes. */
export function pendingFinalizationOptions(
  items: readonly Appointment[],
): PendingFinalizationOptions {
  const options = (pick: (item: Appointment) => [string, string]) =>
    [...new Map(items.map(pick)).entries()]
      .map(([optionId, name]) => ({ id: optionId, name }))
      .sort(
        (left, right) =>
          left.name.localeCompare(right.name, "pt-BR") ||
          left.id.localeCompare(right.id),
      );
  return {
    total: items.length,
    professionals: options((item) => [
      item.professionalId,
      item.professionalName,
    ]),
    services: options((item) => [item.serviceId, item.serviceName]),
  };
}
