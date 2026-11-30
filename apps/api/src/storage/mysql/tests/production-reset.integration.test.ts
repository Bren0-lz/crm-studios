import { randomBytes } from "node:crypto";
import { compare } from "bcryptjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database as Pool } from "../../../infrastructure/mysql-client.js";
import {
  previewProductionReset,
  ProductionResetError,
  productionResetInputSchema,
  resetForProduction,
} from "../../../production-reset.js";
import { revealPassword } from "../../../security/password-storage.js";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../test-support/mysql-database.js";

const key = randomBytes(32).toString("base64");
const adminId = "22222222-2222-4222-8222-222222222222";
const clinicId = "11111111-1111-4111-8111-111111111111";

const input = {
  currentAdminEmail: "admin@movimenta.local",
  newAdminEmail: "Aryana@Studio.com.br",
  newAdminName: "Aryana",
  newPassword: "uma-senha-forte-1",
  clinicName: "Studios Aryana",
};

describe("limpeza para produção: validação da entrada", () => {
  it("recusa a senha do seed demo e senha curta", () => {
    expect(
      productionResetInputSchema.safeParse({
        ...input,
        newPassword: "Admin@123",
      }).success,
    ).toBe(false);
    expect(
      productionResetInputSchema.safeParse({ ...input, newPassword: "curta" })
        .success,
    ).toBe(false);
    expect(productionResetInputSchema.parse(input).newAdminEmail).toBe(
      "aryana@studio.com.br",
    );
  });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)(
  "mysql: limpeza para produção",
  () => {
    let database: TestDatabase;
    let pool: Pool;

    beforeAll(async () => {
      database = await createTestDatabase("prodreset");
      pool = database.pool;
      await pool.query(
        `INSERT INTO users (id, clinic_id, full_name, email, password_hash, role)
         VALUES ('99999999-0000-4000-8000-000000000001', $1, 'Recepção', 'recepcao@teste.local', 'x', 'user')`,
        [clinicId],
      );
      await pool.query(
        `INSERT INTO branches (id, clinic_id, name, is_default)
         VALUES ('99999999-0000-4000-8000-000000000002', $1, 'Filial teste', 0)`,
        [clinicId],
      );
    }, 120_000);

    afterAll(async () => {
      await database?.drop();
    });

    it("mostra o que será apagado sem apagar", async () => {
      const preview = await previewProductionReset(pool);
      const tables = preview.tablesToEmpty.map((item) => item.table);
      expect(tables).toEqual(
        expect.arrayContaining(["patients", "appointments", "professionals"]),
      );
      expect(tables).not.toContain("users");
      expect(tables).not.toContain("schema_migrations");
      expect(preview.users.map((user) => user.email)).toContain(
        "recepcao@teste.local",
      );
    });

    it("não apaga nada se o admin não existir ou faltar a chave", async () => {
      await expect(
        resetForProduction(
          pool,
          { ...input, currentAdminEmail: "ninguem@teste.local" },
          key,
        ),
      ).rejects.toBeInstanceOf(ProductionResetError);
      await expect(resetForProduction(pool, input, "")).rejects.toThrow();
      const preview = await previewProductionReset(pool);
      expect(preview.tablesToEmpty.length).toBeGreaterThan(0);
    });

    it("deixa só a clínica, a filial padrão e o admin com a senha nova", async () => {
      const result = await resetForProduction(pool, input, key);
      expect(result.adminUserId).toBe(adminId);

      const preview = await previewProductionReset(pool);
      expect(preview.tablesToEmpty.map((item) => item.table)).toEqual([
        "assessment_templates",
      ]);
      expect(preview.clinics).toEqual([
        { id: clinicId, name: "Studios Aryana" },
      ]);
      expect(preview.branches).toHaveLength(1);
      expect(preview.branches[0]!.isDefault).toBe(true);
      expect(preview.users).toEqual([
        {
          id: adminId,
          email: "aryana@studio.com.br",
          fullName: "Aryana",
          role: "admin",
        },
      ]);

      const user = (
        await pool.query<{
          hash: string;
          encrypted: string;
          sessionVersion: number;
        }>(
          `SELECT password_hash AS "hash", password_encrypted AS "encrypted",
             session_version AS "sessionVersion" FROM users WHERE id = $1`,
          [adminId],
        )
      ).rows[0]!;
      expect(await compare("uma-senha-forte-1", user.hash)).toBe(true);
      expect(await compare("Admin@123", user.hash)).toBe(false);
      expect(revealPassword(user.encrypted, key)).toBe("uma-senha-forte-1");
      expect(user.sessionVersion).toBeGreaterThan(0);

      const branch = (
        await pool.query<{ street: string | null }>(
          "SELECT street FROM branches WHERE clinic_id = $1",
          [clinicId],
        )
      ).rows[0]!;
      expect(branch.street).toBeNull();

      const links = await pool.query(
        "SELECT user_id FROM user_branches WHERE user_id <> $1",
        [adminId],
      );
      expect(links.rows).toHaveLength(0);

      // A checagem de chave estrangeira voltou e não sobrou referência quebrada.
      const fk = (
        await pool.query<{ value: number | string }>(
          `SELECT @@FOREIGN_KEY_CHECKS AS "value"`,
        )
      ).rows[0]!;
      expect(Number(fk.value)).toBe(1);
    });
  },
);
