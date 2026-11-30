import {
  type ProfessionalAvailability,
  type ProfessionalAvailabilityInput,
  availabilityMinutes,
  availabilityTime,
  professionalAvailabilityInputSchema,
} from "@crm/contracts";
import type { PoolClient } from "../../infrastructure/mysql-client.js";
import type { MysqlRepositoryContext } from "./context.js";
import { branchClause } from "./helpers.js";
import { insertRows } from "./sql.js";

interface AvailabilityRow {
  professionalId: string;
  weekday: number;
  startMinute: number;
  endMinute: number;
}

const toInterval = (row: AvailabilityRow) => ({
  weekday: Number(row.weekday),
  start: availabilityTime(Number(row.startMinute)),
  end: availabilityTime(Number(row.endMinute)),
});

const availabilityColumns =
  'professional_id AS "professionalId",weekday,start_minute AS "startMinute",end_minute AS "endMinute"';

async function readIntervals(
  client: PoolClient,
  clinicId: string,
  professionalId: string,
) {
  const result = await client.query<AvailabilityRow>(
    `SELECT ${availabilityColumns} FROM professional_availability WHERE clinic_id=$1 AND professional_id=$2 ORDER BY weekday,start_minute`,
    [clinicId, professionalId],
  );
  return result.rows.map(toInterval);
}

/** Expediente semanal das profissionais (DP1): horários gravados em minutos do dia. */
export function createProfessionalAvailabilityRepository(
  context: MysqlRepositoryContext,
) {
  return {
    async listProfessionalAvailability(
      clinicId: string,
    ): Promise<ProfessionalAvailability[]> {
      const professionals = await context.pool.query<{ id: string }>(
        `SELECT id FROM professionals WHERE clinic_id=$1 AND active AND ${branchClause("branch_id", 2)} ORDER BY full_name`,
        [clinicId, context.branchReadIds()],
      );
      const rows = await context.pool.query<AvailabilityRow>(
        `SELECT a.professional_id AS "professionalId",a.weekday,a.start_minute AS "startMinute",a.end_minute AS "endMinute" FROM professional_availability a JOIN professionals p ON p.clinic_id=a.clinic_id AND p.id=a.professional_id WHERE a.clinic_id=$1 AND p.active AND ${branchClause("p.branch_id", 2)} ORDER BY a.weekday,a.start_minute`,
        [clinicId, context.branchReadIds()],
      );
      return professionals.rows.map((professional) => ({
        professionalId: professional.id,
        intervals: rows.rows
          .filter((row) => row.professionalId === professional.id)
          .map(toInterval),
      }));
    },
    async getProfessionalAvailability(
      clinicId: string,
      professionalId: string,
    ): Promise<ProfessionalAvailability | null> {
      return context.inTransaction(async (client) => {
        const professional = await client.query(
          "SELECT id FROM professionals WHERE clinic_id=$1 AND id=$2",
          [clinicId, professionalId],
        );
        if (!professional.rowCount) return null;
        return {
          professionalId,
          intervals: await readIntervals(client, clinicId, professionalId),
        };
      });
    },
    async saveProfessionalAvailability(
      clinicId: string,
      actorUserId: string,
      professionalId: string,
      input: ProfessionalAvailabilityInput,
    ): Promise<ProfessionalAvailability | null> {
      const { intervals } = professionalAvailabilityInputSchema.parse(input);
      return context.inTransaction(async (client) => {
        // A trava na linha da profissional serializa dois salvamentos simultâneos.
        const professional = await client.query(
          "SELECT id FROM professionals WHERE clinic_id=$1 AND id=$2 FOR UPDATE",
          [clinicId, professionalId],
        );
        if (!professional.rowCount) return null;
        await client.query(
          "DELETE FROM professional_availability WHERE clinic_id=$1 AND professional_id=$2",
          [clinicId, professionalId],
        );
        await insertRows(
          client,
          "professional_availability",
          intervals.map((item) => ({
            clinic_id: clinicId,
            professional_id: professionalId,
            weekday: item.weekday,
            start_minute: availabilityMinutes(item.start),
            end_minute: availabilityMinutes(item.end),
          })),
        );
        await context.addAdminAudit(
          client,
          clinicId,
          actorUserId,
          "professional.availability_updated",
          "professional",
          professionalId,
          { intervals: intervals.length },
        );
        return {
          professionalId,
          intervals: await readIntervals(client, clinicId, professionalId),
        };
      });
    },
  };
}
