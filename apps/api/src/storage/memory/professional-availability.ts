import {
  type ProfessionalAvailability,
  type ProfessionalAvailabilityInput,
  professionalAvailabilityInputSchema,
  sortAvailabilityIntervals,
} from "@crm/contracts";
import type { MemoryRepositoryContext } from "./context.js";

/** Expediente semanal das profissionais (DP1). */
export function createProfessionalAvailabilityRepository(
  context: MemoryRepositoryContext,
) {
  const intervalsOf = (clinicId: string, professionalId: string) =>
    sortAvailabilityIntervals(
      context.professionalAvailability.filter(
        (item) =>
          item.clinicId === clinicId && item.professionalId === professionalId,
      ),
    ).map(({ weekday, start, end }) => ({ weekday, start, end }));
  const findProfessional = (clinicId: string, professionalId: string) =>
    context.professionals.find(
      (item) => item.clinicId === clinicId && item.id === professionalId,
    );
  return {
    async listProfessionalAvailability(
      clinicId: string,
    ): Promise<ProfessionalAvailability[]> {
      return context.professionals
        .filter(
          (item) =>
            item.clinicId === clinicId &&
            item.active &&
            context.inBranchScope(item),
        )
        .sort((left, right) => left.fullName.localeCompare(right.fullName))
        .map((item) => ({
          professionalId: item.id,
          intervals: intervalsOf(clinicId, item.id),
        }));
    },
    async getProfessionalAvailability(
      clinicId: string,
      professionalId: string,
    ): Promise<ProfessionalAvailability | null> {
      if (!findProfessional(clinicId, professionalId)) return null;
      return {
        professionalId,
        intervals: intervalsOf(clinicId, professionalId),
      };
    },
    async saveProfessionalAvailability(
      clinicId: string,
      actorUserId: string,
      professionalId: string,
      input: ProfessionalAvailabilityInput,
    ): Promise<ProfessionalAvailability | null> {
      if (!findProfessional(clinicId, professionalId)) return null;
      const { intervals } = professionalAvailabilityInputSchema.parse(input);
      const kept = context.professionalAvailability.filter(
        (item) =>
          item.clinicId !== clinicId || item.professionalId !== professionalId,
      );
      context.professionalAvailability.splice(
        0,
        context.professionalAvailability.length,
        ...kept,
        ...intervals.map((item) => ({ ...item, clinicId, professionalId })),
      );
      context.recordAudit(
        clinicId,
        actorUserId,
        "professional.availability_updated",
        "professional",
        { intervals: intervals.length },
        professionalId,
      );
      return { professionalId, intervals };
    },
  };
}
