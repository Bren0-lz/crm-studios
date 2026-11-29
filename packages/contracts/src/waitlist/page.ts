import { z } from "zod";
import { emptyQueryToUndefined } from "../common/model.js";
import { listPageSchema } from "../common/pagination.js";
import {
  activeWaitlistStatuses,
  groupWaitlistItemKey,
  waitlistDemand,
  waitlistItemKey,
  waitlistKindLabels,
  waitlistPosition,
} from "./model.js";
import type { GroupWorkspace } from "../agenda/types.js";
import type {
  GroupWaitlistItem,
  WaitlistDemand,
  WaitlistEntry,
} from "./types.js";

/** Situação do filtro da lista: "Na fila" junta aguardando e avisado; "Todas" inclui quem saiu. */
export const waitlistStatusFilterSchema = z.enum([
  "queue",
  "waiting",
  "contacted",
  "served",
  "cancelled",
  "all",
]);
export type WaitlistStatusFilter = z.infer<typeof waitlistStatusFilterSchema>;

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(emptyQueryToUndefined, schema.optional());

/**
 * Filtros da lista paginada de espera (`GET /waitlist/page`). Parâmetros vazios são ignorados.
 * - `search`: nome do cliente (sem diferenciar maiúsculas nem acentos);
 * - `item`: chave do item aguardado (`service:<id>` ou `product:<id>`, `waitlistItemKey`);
 *   a espera das turmas entra pelo serviço da turma;
 * - `status`: `queue` (padrão), uma situação ou `all`. A espera das turmas conta como
 *   "Aguardando".
 */
export const waitlistPageFilterSchema = z.object({
  search: optional(z.string().trim().max(160)),
  item: optional(
    z
      .string()
      .trim()
      .regex(/^(service|product):[\w-]{1,64}$/),
  ),
  status: z.preprocess(
    emptyQueryToUndefined,
    waitlistStatusFilterSchema.default("queue"),
  ),
});
export type WaitlistPageFilter = z.infer<typeof waitlistPageFilterSchema>;

export const waitlistPageQuerySchema = z.intersection(
  waitlistPageFilterSchema,
  listPageSchema,
);
export type WaitlistPageQuery = z.infer<typeof waitlistPageQuerySchema>;

/**
 * Linha da lista de espera: uma entrada (com a posição na fila do item, ou `null` fora da
 * fila) ou a espera de uma turma cheia (RE14). As entradas vêm antes, por entrada na lista;
 * depois a espera das turmas, por turma e posição.
 */
export type WaitlistPageRow =
  | { type: "entry"; entry: WaitlistEntry; position: number | null }
  | { type: "group"; item: GroupWaitlistItem };

/** Item que pode ser escolhido no filtro "Item". */
export interface WaitlistItemOption {
  key: string;
  label: string;
}

/**
 * Cartões e tabela "Maior procura", opções do filtro "Item" e total de linhas sem filtro
 * (`GET /waitlist/summary`).
 */
export interface WaitlistSummary {
  demand: WaitlistDemand[];
  items: WaitlistItemOption[];
  total: number;
}

const fold = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").trim();

/** Ordem da espera das turmas: turma, posição na fila e entrada. */
export function compareGroupWaitlistItems(
  left: GroupWaitlistItem,
  right: GroupWaitlistItem,
) {
  return (
    left.group.name.localeCompare(right.group.name, "pt-BR") ||
    (left.enrollment.queuePosition ?? 0) -
      (right.enrollment.queuePosition ?? 0) ||
    left.enrollment.enrolledAt.localeCompare(right.enrollment.enrolledAt) ||
    left.enrollment.id.localeCompare(right.enrollment.id)
  );
}

/** Espera das turmas (matrículas `waitlisted` com a turma), na ordem da lista. */
export function groupWaitlistItems(
  workspace: Pick<GroupWorkspace, "groups" | "enrollments">,
): GroupWaitlistItem[] {
  const groups = new Map(workspace.groups.map((item) => [item.id, item]));
  return workspace.enrollments
    .filter((item) => item.status === "waitlisted")
    .flatMap((enrollment) => {
      const group = groups.get(enrollment.groupId);
      return group ? [{ enrollment, group }] : [];
    })
    .sort(compareGroupWaitlistItems);
}

/**
 * Versão em memória da lista paginada de espera (o MySQL faz o mesmo no SQL). `entries` na
 * ordem de entrada (criação, id) e `groupItems` na ordem de `compareGroupWaitlistItems`.
 */
export function filterWaitlistPage(
  entries: readonly WaitlistEntry[],
  groupItems: readonly GroupWaitlistItem[],
  filter: WaitlistPageFilter,
): WaitlistPageRow[] {
  const term = filter.search ? fold(filter.search) : "";
  const status = filter.status ?? "queue";
  const entryRows = entries
    .filter(
      (entry) =>
        (status === "all" ||
          (status === "queue"
            ? activeWaitlistStatuses.includes(entry.status)
            : entry.status === status)) &&
        (!filter.item || waitlistItemKey(entry) === filter.item) &&
        (!term || fold(entry.patientName).includes(term)),
    )
    .map((entry): WaitlistPageRow => ({
      type: "entry",
      entry,
      position: waitlistPosition(entry, entries),
    }));
  const groupRows = ["all", "queue", "waiting"].includes(status)
    ? groupItems
        .filter(
          (item) =>
            item.enrollment.status === "waitlisted" &&
            (!filter.item || groupWaitlistItemKey(item) === filter.item) &&
            (!term || fold(item.enrollment.patientName).includes(term)),
        )
        .map((item): WaitlistPageRow => ({ type: "group", item }))
    : [];
  return [...entryRows, ...groupRows];
}

/** Resumo da lista de espera (procura, itens do filtro e total), versão em memória. */
export function waitlistSummary(
  entries: readonly WaitlistEntry[],
  groupItems: readonly GroupWaitlistItem[],
): WaitlistSummary {
  const waitlisted = groupItems.filter(
    (item) => item.enrollment.status === "waitlisted",
  );
  const items = new Map<string, string>();
  for (const entry of entries)
    items.set(
      waitlistItemKey(entry),
      `${entry.itemName} (${waitlistKindLabels[entry.kind].toLowerCase()})`,
    );
  for (const item of waitlisted)
    items.set(
      groupWaitlistItemKey(item),
      `${item.group.serviceName} (${waitlistKindLabels.service.toLowerCase()})`,
    );
  return {
    demand: waitlistDemand(entries, waitlisted),
    items: [...items.entries()]
      .map(([key, label]) => ({ key, label }))
      .sort(
        (left, right) =>
          left.label.localeCompare(right.label, "pt-BR") ||
          left.key.localeCompare(right.key),
      ),
    total: entries.length + waitlisted.length,
  };
}
