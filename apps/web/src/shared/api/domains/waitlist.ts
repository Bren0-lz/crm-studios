import type {
  GroupWaitlistItem,
  WaitlistEntry,
  WaitlistEntryInput,
  WaitlistEntryUpdate,
  WaitlistOptions,
  WaitlistPageFilter,
  WaitlistPageRow,
  WaitlistSummary,
  ListPage,
} from "@crm/contracts";
import { pageQuery } from "../page-query";
import { request } from "../transport";

export const waitlistApi = {
  waitlist: () => request<WaitlistEntry[]>("/waitlist"),
  /** Espera das turmas (matrículas `waitlisted`), mostrada junto da lista (RE14). */
  groupWaitlist: () => request<GroupWaitlistItem[]>("/waitlist/groups"),
  waitlistOptions: () => request<WaitlistOptions>("/waitlist/options"),
  /** Página da lista de espera (PG8): entradas e espera das turmas, filtradas no servidor. */
  waitlistPage: (
    filter: Partial<Record<keyof WaitlistPageFilter, string>>,
    page: { offset: number; limit: number },
  ) =>
    request<ListPage<WaitlistPageRow>>(
      `/waitlist/page${pageQuery(filter, page)}`,
    ),
  /** "Maior procura", itens do filtro e total da lista de espera. */
  waitlistSummary: () => request<WaitlistSummary>("/waitlist/summary"),
  createWaitlistEntry: (input: WaitlistEntryInput) =>
    request<WaitlistEntry>("/waitlist", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateWaitlistEntry: (id: string, input: WaitlistEntryUpdate) =>
    request<WaitlistEntry>(`/waitlist/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  deleteWaitlistEntry: (id: string) =>
    request<void>(`/waitlist/${id}`, { method: "DELETE" }),
};
