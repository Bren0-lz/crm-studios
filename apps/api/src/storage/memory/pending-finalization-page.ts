import {
  filterPendingFinalization,
  paginateArray,
  pendingFinalizationOptions,
  type Appointment,
  type PendingFinalizationPageQuery,
} from "@crm/contracts";
import type { MemoryRepositoryContext } from "./context.js";

/** Itens sem profissional continuam visíveis para todos (como `inProfessionalScope`). */
const inScope = (item: Appointment, professionalIds?: readonly string[]) =>
  !professionalIds ||
  !item.professionalId ||
  professionalIds.includes(item.professionalId);

/**
 * Atendimentos a finalizar paginados (PG8), versão em memória: os pendentes de
 * `listPendingFinalizationAppointments` com os filtros do SQL de
 * `storage/mysql/pending-finalization-page.ts`.
 */
export function createPendingFinalizationPageRepository(
  repositoryContext: MemoryRepositoryContext,
) {
  async function pending(
    clinicId: string,
    now: string,
    professionalIds?: readonly string[],
  ) {
    const items =
      await repositoryContext.operations.listPendingFinalizationAppointments(
        clinicId,
        now,
      );
    return items
      .filter((item) => inScope(item, professionalIds))
      .sort(
        (left, right) =>
          left.startsAt.localeCompare(right.startsAt) ||
          left.id.localeCompare(right.id),
      );
  }
  return {
    async listPendingFinalizationPage(
      clinicId: string,
      now: string,
      query: PendingFinalizationPageQuery,
      professionalIds?: readonly string[],
    ) {
      const { offset, limit, ...filter } = query;
      return paginateArray(
        filterPendingFinalization(
          await pending(clinicId, now, professionalIds),
          filter,
          repositoryContext.clinicSettings.timezone,
        ),
        { offset, limit },
      );
    },
    async getPendingFinalizationOptions(
      clinicId: string,
      now: string,
      professionalIds?: readonly string[],
    ) {
      return pendingFinalizationOptions(
        await pending(clinicId, now, professionalIds),
      );
    },
  };
}
