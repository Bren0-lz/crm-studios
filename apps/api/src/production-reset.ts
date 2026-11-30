import { randomUUID } from "node:crypto";
import { starterAssessmentTemplates } from "@crm/contracts";
import { z } from "zod";
import type { Database } from "./infrastructure/mysql-client.js";
import { preparePassword } from "./security/password-storage.js";

/**
 * Limpeza do banco antes de entregar o sistema: apaga todos os dados de demonstração e de teste
 * (clientes, agenda, financeiro, cadastros…) e deixa só a clínica, a filial padrão e um admin com
 * e-mail e senha novos. Lê as tabelas do próprio banco, então tabela criada por migração futura
 * também é limpa. Não tem desfazer: o CLI exige backup, confirmação do nome do banco e `--executar`.
 */

/** Tabelas que ficam (filtradas abaixo); todas as outras são esvaziadas. */
const KEPT_TABLES = new Set([
  "schema_migrations",
  "clinics",
  "branches",
  "users",
  "user_branches",
  "user_notification_preferences",
]);

/** Endereço fictício que o seed demo grava na filial padrão. */
const DEMO_BRANCH_STREET = "Rua das Flores";

export interface TableCount {
  table: string;
  rows: number;
}

export interface ProductionResetPreview {
  database: string;
  clinics: { id: string; name: string }[];
  users: { id: string; email: string; fullName: string; role: string }[];
  branches: { id: string; name: string; isDefault: boolean }[];
  /** Tabelas que serão esvaziadas, com as linhas atuais (só as que têm linhas). */
  tablesToEmpty: TableCount[];
}

export const productionResetInputSchema = z.object({
  /** E-mail atual do admin que vai continuar (os demais usuários são apagados). */
  currentAdminEmail: z
    .email("Informe o e-mail atual do admin (--admin-atual).")
    .transform((value) => value.toLowerCase()),
  newAdminEmail: z
    .email("Informe um e-mail válido para o admin (--admin-email).")
    .transform((value) => value.toLowerCase()),
  newAdminName: z
    .string()
    .trim()
    .min(3, "Informe o nome do admin (--admin-nome).")
    .max(160),
  newPassword: z
    .string()
    .min(10, "Defina LIMPEZA_SENHA_NOVA com pelo menos 10 caracteres.")
    .max(128)
    .refine(
      (value) => value !== "Admin@123",
      "A senha nova não pode ser a do seed demo.",
    ),
  clinicName: z.string().trim().min(2).max(160).optional(),
  legalName: z.string().trim().min(2).max(200).optional(),
});

export type ProductionResetInput = z.input<typeof productionResetInputSchema>;

export class ProductionResetError extends Error {}

async function listBaseTables(pool: Database) {
  const result = await pool.query<{ table: string }>(
    `SELECT TABLE_NAME AS "table" FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'
     ORDER BY TABLE_NAME`,
  );
  return result.rows.map((row) => row.table);
}

const quoteTable = (table: string) => {
  if (!/^[a-z0-9_]+$/i.test(table))
    throw new ProductionResetError(`Nome de tabela inesperado: ${table}`);
  return `\`${table}\``;
};

/** O que existe hoje e o que a limpeza apagaria. Só lê. */
export async function previewProductionReset(
  pool: Database,
): Promise<ProductionResetPreview> {
  const database = (
    await pool.query<{ name: string }>(`SELECT DATABASE() AS "name"`)
  ).rows[0]!.name;
  const tables = await listBaseTables(pool);
  const tablesToEmpty: TableCount[] = [];
  for (const table of tables) {
    if (KEPT_TABLES.has(table)) continue;
    const rows = Number(
      (
        await pool.query<{ total: number | string }>(
          `SELECT COUNT(*) AS "total" FROM ${quoteTable(table)}`,
        )
      ).rows[0]!.total,
    );
    if (rows > 0) tablesToEmpty.push({ table, rows });
  }
  tablesToEmpty.sort(
    (a, b) => b.rows - a.rows || a.table.localeCompare(b.table),
  );
  const clinics = (
    await pool.query<{ id: string; name: string }>(
      "SELECT id, name FROM clinics ORDER BY created_at",
    )
  ).rows;
  const users = (
    await pool.query<{
      id: string;
      email: string;
      fullName: string;
      role: string;
    }>(
      `SELECT id, email, full_name AS "fullName", role FROM users ORDER BY role, email`,
    )
  ).rows;
  const branches = (
    await pool.query<{ id: string; name: string; isDefault: number }>(
      `SELECT id, name, is_default AS "isDefault" FROM branches ORDER BY is_default DESC, name`,
    )
  ).rows.map((row) => ({ ...row, isDefault: Boolean(row.isDefault) }));
  return { database, clinics, users, branches, tablesToEmpty };
}

/**
 * Apaga os dados e deixa a clínica, a filial padrão e o admin escolhido (com e-mail, nome e senha
 * novos e as sessões abertas derrubadas). Tudo numa transação: se algo falhar, nada muda.
 */
export async function resetForProduction(
  pool: Database,
  rawInput: ProductionResetInput,
  passwordKey?: string,
) {
  const input = productionResetInputSchema.parse(rawInput);
  const preview = await previewProductionReset(pool);
  if (preview.clinics.length !== 1)
    throw new ProductionResetError(
      `O banco tem ${preview.clinics.length} estúdios; a limpeza só funciona com exatamente um.`,
    );
  const clinicId = preview.clinics[0]!.id;
  const admin = preview.users.find(
    (user) =>
      user.email.toLowerCase() === input.currentAdminEmail &&
      user.role === "admin",
  );
  if (!admin)
    throw new ProductionResetError(
      `Nenhum admin com o e-mail ${input.currentAdminEmail}.`,
    );
  const defaultBranch = preview.branches.find((branch) => branch.isDefault);
  if (!defaultBranch)
    throw new ProductionResetError("O estúdio não tem filial padrão.");
  // Falta de chave falha aqui, antes de apagar qualquer coisa.
  const password = await preparePassword(input.newPassword, passwordKey);
  const tables = await listBaseTables(pool);

  const client = await pool.connect();
  try {
    // Sem a checagem de chave estrangeira a ordem dos DELETE não importa; ela volta no finally.
    await client.query("SET FOREIGN_KEY_CHECKS = 0");
    await client.query("BEGIN");
    for (const table of tables) {
      if (!KEPT_TABLES.has(table))
        await client.query(`DELETE FROM ${quoteTable(table)}`);
    }
    await client.query("DELETE FROM users WHERE id <> $1", [admin.id]);
    await client.query("DELETE FROM branches WHERE id <> $1", [
      defaultBranch.id,
    ]);
    await client.query(
      "DELETE FROM user_branches WHERE user_id <> $1 OR branch_id <> $2",
      [admin.id, defaultBranch.id],
    );
    await client.query(
      "DELETE FROM user_notification_preferences WHERE user_id <> $1",
      [admin.id],
    );
    await client.query(
      `UPDATE users SET email = $2, full_name = $3, password_hash = $4, password_encrypted = $5,
         active = 1, all_branches = 1, whatsapp = NULL, avatar_data_url = NULL,
         session_version = session_version + 1, updated_at = NOW(6)
       WHERE id = $1`,
      [
        admin.id,
        input.newAdminEmail,
        input.newAdminName,
        password.passwordHash,
        password.passwordEncrypted,
      ],
    );
    // A filial só perde o endereço fictício do seed; endereço real fica.
    await client.query(
      `UPDATE branches SET postal_code = NULL, street = NULL, number = NULL, complement = NULL,
         neighborhood = NULL, city = NULL, state = NULL, reference = NULL, phones = '[]',
         updated_at = NOW(6)
       WHERE id = $1 AND street = $2`,
      [defaultBranch.id, DEMO_BRANCH_STREET],
    );
    if (input.clinicName || input.legalName)
      await client.query(
        `UPDATE clinics SET name = COALESCE($2, name), legal_name = COALESCE($3, legal_name),
           updated_at = NOW(6)
         WHERE id = $1`,
        [clinicId, input.clinicName ?? null, input.legalName ?? null],
      );
    // Os modelos iniciais de avaliação voltam como num banco novo.
    for (const template of starterAssessmentTemplates) {
      const id = randomUUID();
      await client.query(
        `INSERT INTO assessment_templates (id, clinic_id, name, specialty, fields, version, status, family_id)
         VALUES ($1, $2, $3, $4, $5, 1, 'published', $1)`,
        [id, clinicId, template.name, template.specialty, template.fields],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.query("SET FOREIGN_KEY_CHECKS = 1").catch(() => undefined);
    client.release();
  }
  return {
    clinicId,
    adminUserId: admin.id,
    branchId: defaultBranch.id,
    emptiedTables: preview.tablesToEmpty,
  };
}
