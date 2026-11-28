import {
  automaticPatientTagNames,
  buildPatientFilterOptions,
  matchesPatientProfile,
  matchesPatientSegment,
  paginateArray,
  patientTagKey,
  withAutomaticPatientTags,
  type Patient,
  type PatientListContext,
  type PatientPageFilter,
  type PatientPageQuery,
  type PatientTagCounts,
} from "@crm/contracts";
import { clientSegments } from "../../modules/patients/client-segments.js";
import type { MemoryRepositoryContext } from "./context.js";

/**
 * Lista paginada de clientes (PG2), versão em memória: os mesmos filtros do SQL de
 * `storage/mysql/patient-page.ts` com `filter/sort/slice`.
 */
export function createPatientPageRepository(
  repositoryContext: MemoryRepositoryContext,
) {
  const operations = () => repositoryContext.operations;

  async function filteredPatients(
    clinicId: string,
    filter: PatientPageFilter,
    context: PatientListContext,
  ): Promise<Patient[]> {
    const repository = operations();
    const overdue = context.overdueToday
      ? new Set(
          await repository.listOverduePatientIds(
            clinicId,
            context.overdueToday,
          ),
        )
      : null;
    let patients = (await repository.listPatients(clinicId, filter.search)).map(
      (patient) => withAutomaticPatientTags(patient, overdue),
    );
    if (filter.withoutGroup) {
      const ids = new Set(
        await repository.listSubscriberIdsWithoutGroup(clinicId),
      );
      patients = patients.filter((patient) => ids.has(patient.id));
    }
    if (filter.segment) {
      // A rota exige `finance.view` para os segmentos financeiros.
      const summary = await clientSegments(repository, clinicId, true);
      patients = patients.filter((patient) =>
        matchesPatientSegment(
          summary.find((item) => item.patientId === patient.id),
          filter.segment,
        ),
      );
    }
    const { record, ...profile } = filter;
    return patients
      .filter((patient) => matchesPatientProfile(patient, profile))
      .filter((patient) => !filter.status || patient.status === filter.status)
      .filter((patient) => {
        if (record === "with_email") return Boolean(patient.email);
        if (record === "without_email") return !patient.email;
        if (record === "birthday_month")
          return (
            Boolean(patient.birthDate) &&
            Number(patient.birthDate!.slice(5, 7)) === context.birthMonth
          );
        return true;
      })
      .filter(
        (patient) =>
          !filter.tags?.length ||
          filter.tags.some((tag) => patient.tags.includes(tag)),
      );
  }

  const byId = (a: Patient, b: Patient) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  const byName = (a: Patient, b: Patient) =>
    a.fullName.localeCompare(b.fullName, "pt-BR") || byId(a, b);
  const byCreation = (a: Patient, b: Patient) =>
    a.createdAt.localeCompare(b.createdAt) || byId(a, b);

  return {
    async listPatientPage(
      clinicId: string,
      query: PatientPageQuery,
      context: PatientListContext,
    ) {
      const { offset, limit, ...filter } = query;
      const patients = await filteredPatients(clinicId, filter, context);
      const sorted = patients.sort((a, b) => {
        if (filter.sort === "name_desc") return byName(b, a);
        if (filter.sort === "newest") return byCreation(b, a);
        if (filter.sort === "oldest") return byCreation(a, b);
        return byName(a, b);
      });
      return paginateArray(sorted, { offset, limit });
    },

    async countPatientTags(
      clinicId: string,
      filter: PatientPageFilter,
      context: PatientListContext,
    ): Promise<PatientTagCounts> {
      const patients = await filteredPatients(clinicId, filter, context);
      const names = new Map<string, string>(
        automaticPatientTagNames.map((name) => [patientTagKey(name), name]),
      );
      const tags: Record<string, number> = {};
      for (const patient of patients)
        for (const tag of new Set(patient.tags)) {
          const name = names.get(patientTagKey(tag)) ?? tag;
          names.set(patientTagKey(tag), name);
          tags[name] = (tags[name] ?? 0) + 1;
        }
      return { total: patients.length, tags };
    },

    async listPatientFilterOptions(clinicId: string) {
      return buildPatientFilterOptions(
        await operations().listPatients(clinicId),
      );
    },
  };
}
