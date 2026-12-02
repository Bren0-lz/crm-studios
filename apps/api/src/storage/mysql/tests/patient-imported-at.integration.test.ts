import {
  INCOMPLETE_REGISTRATION_TAG,
  INVALID_CPF_TAG,
  MISSING_EMAIL_TAG,
  MISSING_PHONE_TAG,
  patientImportInputSchema,
  patientPageFilterSchema,
  patientUpdateInputSchema,
  withAutomaticPatientTags,
} from "@crm/contracts";
import type { Database as Pool } from "../../../infrastructure/mysql-client.js";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../test-support/mysql-database.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MemoryClinicRepository } from "../../../memory-repository.js";
import { MysqlClinicRepository } from "../../../mysql-repository.js";
import type { ClinicRepository } from "../../../repository.js";
import { nextTestCpf } from "../../../test-support/cpf.js";
import { testPatientContact } from "../../../test-support/patient-contact.js";

const clinicId = "11111111-1111-4111-8111-111111111111";

const imported = (fullName: string, phone: string) =>
  patientImportInputSchema.parse({
    fullName,
    phone,
    cpf: nextTestCpf(),
    tags: [],
  });

for (const storage of ["memory", "mysql"] as const) {
  describe.skipIf(storage === "mysql" && !process.env.TEST_DATABASE_URL)(
    `${storage}: cliente importado pela planilha (CD3)`,
    () => {
      let repository: ClinicRepository;
      let database: TestDatabase | undefined;
      let pool: Pool | undefined;

      beforeAll(async () => {
        if (storage === "memory") return;
        database = await createTestDatabase("imported");
        pool = database.pool;
        repository = new MysqlClinicRepository(pool);
      }, 60_000);

      beforeEach(() => {
        if (storage === "memory") repository = new MemoryClinicRepository();
      });

      afterAll(async () => {
        await database?.drop();
      });

      it("grava a data da importação só nos importados e ela sobrevive à edição", async () => {
        const before = Date.now();
        expect(
          await repository.importPatients(clinicId, [
            imported("Nina Planilha", "11955580001"),
          ]),
        ).toMatchObject({ created: 1, skipped: 0, updated: 0 });
        const manual = await repository.createPatient(clinicId, {
          fullName: "Otto Manual",
          phone: "11955580002",
          cpf: nextTestCpf(),
          tags: [],
          ...testPatientContact,
        });

        const [nina] = await repository.listPatients(clinicId, "Nina Planilha");
        expect(nina?.importedAt).toEqual(expect.any(String));
        expect(Date.parse(nina!.importedAt!)).toBeGreaterThanOrEqual(
          before - 1_000,
        );
        expect(
          (await repository.getPatient(clinicId, manual.id))?.importedAt,
        ).toBeUndefined();
        expect(withAutomaticPatientTags(nina!, null).tags).toEqual([
          INCOMPLETE_REGISTRATION_TAG,
          MISSING_EMAIL_TAG,
        ]);
        expect(withAutomaticPatientTags(manual, null).tags).toEqual([]);

        if (pool) {
          const rows = await pool.query<{
            fullName: string;
            imported: number;
          }>(
            `SELECT full_name AS "fullName", imported_at IS NOT NULL AS imported
             FROM patients WHERE clinic_id = $1 AND full_name IN ('Nina Planilha', 'Otto Manual')
             ORDER BY full_name`,
            [clinicId],
          );
          expect(
            rows.rows.map((row) => [row.fullName, Number(row.imported)]),
          ).toEqual([
            ["Nina Planilha", 1],
            ["Otto Manual", 0],
          ]);
        }

        const updated = await repository.updatePatient(
          clinicId,
          nina!.id,
          patientUpdateInputSchema.parse({
            fullName: "Nina Planilha",
            phone: "11955580001",
            cpf: nina!.cpf,
            email: "nina@example.com",
            tags: [],
            ...testPatientContact,
          }),
        );
        expect(updated?.importedAt).toBe(nina!.importedAt);
        expect(withAutomaticPatientTags(updated!, null).tags).toEqual([]);
      });

      it("guarda o CPF errado da planilha e marca 'CPF inválido' até o CPF ser preenchido", async () => {
        await repository.importPatients(clinicId, [
          patientImportInputSchema.parse({
            fullName: "Rui Cpf Errado",
            phone: "11955580003",
            invalidCpf: "123.456.789-00",
            email: "rui@example.com",
            tags: [],
            ...testPatientContact,
          }),
        ]);
        const [rui] = await repository.listPatients(clinicId, "Rui Cpf Errado");
        expect(rui?.cpf).toBeUndefined();
        expect(rui?.importedInvalidCpf).toBe("123.456.789-00");
        expect(withAutomaticPatientTags(rui!, null).tags).toEqual([
          INVALID_CPF_TAG,
        ]);
        expect(
          (await repository.getPatient(clinicId, rui!.id))?.importedInvalidCpf,
        ).toBe("123.456.789-00");

        const updated = await repository.updatePatient(
          clinicId,
          rui!.id,
          patientUpdateInputSchema.parse({
            fullName: "Rui Cpf Errado",
            phone: "11955580003",
            cpf: nextTestCpf(),
            email: "rui@example.com",
            tags: [],
            ...testPatientContact,
          }),
        );
        expect(withAutomaticPatientTags(updated!, null).tags).toEqual([]);
      });

      it("importa sem telefone, sem tratar telefones vazios como duplicados, com 'Falta telefone'", async () => {
        const withoutPhone = (fullName: string, whatsapp: string) =>
          patientImportInputSchema.parse({
            fullName,
            cpf: nextTestCpf(),
            email: "sem-fone@example.com",
            tags: [],
            ...testPatientContact,
            // WhatsApp repetido seria duplicado: cada um com o seu.
            whatsapp,
          });
        expect(
          await repository.importPatients(clinicId, [
            withoutPhone("Vera Sem Fone", "11955581001"),
            withoutPhone("Wagner Sem Fone", "11955581002"),
          ]),
        ).toMatchObject({ created: 2, skipped: 0 });
        // Nova importação sem telefone também não colide com os já gravados sem ele.
        expect(
          await repository.importPatients(clinicId, [
            withoutPhone("Xênia Sem Fone", "11955581003"),
          ]),
        ).toMatchObject({ created: 1, skipped: 0 });

        const [vera] = await repository.listPatients(clinicId, "Vera Sem Fone");
        expect(vera?.phone).toBe("");
        expect(withAutomaticPatientTags(vera!, null).tags).toEqual([
          MISSING_PHONE_TAG,
        ]);
        const counts = await repository.countPatientTags(
          clinicId,
          patientPageFilterSchema.parse({}),
          {
            today: "2026-12-01",
            renewalHorizon: "2026-12-31",
            birthMonth: 12,
            overdueToday: null,
          },
        );
        expect(counts.tags[MISSING_PHONE_TAG]).toBe(3);
      });

      it("não importa cliente com WhatsApp já cadastrado ou repetido no lote", async () => {
        await repository.createPatient(clinicId, {
          fullName: "Beto Cadastrado",
          phone: "11955590001",
          cpf: nextTestCpf(),
          tags: [],
          ...testPatientContact,
          whatsapp: "(11) 95559-9999",
        });
        const withWhatsapp = (
          fullName: string,
          phone: string,
          whatsapp?: string,
        ) =>
          patientImportInputSchema.parse({
            fullName,
            phone,
            cpf: nextTestCpf(),
            whatsapp,
            tags: [],
          });
        expect(
          await repository.importPatients(clinicId, [
            withWhatsapp("Caio Repetido", "11955590002", "11955599999"),
            withWhatsapp("Dora Nova", "11955590003", "11955598888"),
            withWhatsapp("Edu Repetido", "11955590004", "11955598888"),
            withWhatsapp("Fábio Sem Whats", "11955590005"),
            withWhatsapp("Gil Sem Whats", "11955590006"),
          ]),
        ).toMatchObject({ created: 3, skipped: 2, updated: 0 });
        const names = (await repository.listPatients(clinicId)).map(
          (patient) => patient.fullName,
        );
        expect(names).toEqual(
          expect.arrayContaining(["Dora Nova", "Fábio Sem Whats", "Gil Sem Whats"]),
        );
        expect(names).not.toContain("Caio Repetido");
        expect(names).not.toContain("Edu Repetido");
      });
    },
  );
}
