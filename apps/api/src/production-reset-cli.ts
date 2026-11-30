// Limpa o banco antes da entrega: apaga dados demo e de teste e deixa só a clínica, a filial
// padrão e um admin com e-mail e senha novos. Sem `--executar`, só mostra o que seria apagado.
//
//   npm run db:limpar-producao                         (simulação)
//   LIMPEZA_SENHA_NOVA='…' npm run db:limpar-producao -- --executar --banco <nome do banco> \
//     --admin-atual admin@movimenta.local --admin-email <novo e-mail> --admin-nome "<nome>" \
//     [--clinica "<nome do estúdio>"] [--razao-social "<razão social>"]
//
// Usa DATABASE_URL e PASSWORD_ENCRYPTION_KEY (a mesma chave do servidor, senão a senha não
// pode ser consultada depois). A senha vem da variável LIMPEZA_SENHA_NOVA, fora do histórico.
import { parseArgs } from "node:util";
import { z } from "zod";
import { config } from "./config.js";
import { createDatabasePool } from "./database.js";
import {
  previewProductionReset,
  ProductionResetError,
  resetForProduction,
} from "./production-reset.js";

const { values } = parseArgs({
  options: {
    executar: { type: "boolean", default: false },
    banco: { type: "string" },
    "admin-atual": { type: "string" },
    "admin-email": { type: "string" },
    "admin-nome": { type: "string" },
    clinica: { type: "string" },
    "razao-social": { type: "string" },
  },
});

const out = (line = "") => process.stdout.write(`${line}\n`);
const pool = createDatabasePool({ max: 1, url: config.DATABASE_URL });

try {
  const preview = await previewProductionReset(pool);
  out(`Banco: ${preview.database}`);
  out(
    `Estúdios: ${preview.clinics.map((c) => c.name).join(", ") || "nenhuma"}`,
  );
  out(
    `Filiais: ${preview.branches.map((b) => `${b.name}${b.isDefault ? " (padrão)" : ""}`).join(", ")}`,
  );
  out("Usuários:");
  for (const user of preview.users)
    out(
      `  ${user.role === "admin" ? "admin  " : "usuário"} ${user.email} — ${user.fullName}`,
    );
  const total = preview.tablesToEmpty.reduce((sum, item) => sum + item.rows, 0);
  out(
    `\nSerão apagadas ${total} linhas em ${preview.tablesToEmpty.length} tabelas:`,
  );
  for (const item of preview.tablesToEmpty)
    out(`  ${item.table}: ${item.rows}`);
  out(
    "\nFicam: o estúdio, a filial padrão e só o admin escolhido (os outros usuários e filiais saem).",
  );

  if (!values.executar) {
    out(
      "\nSimulação: nada foi apagado. Para executar, faça um backup e rode com --executar.",
    );
  } else {
    if (values.banco !== preview.database)
      throw new ProductionResetError(
        `Confirme o banco com --banco ${preview.database} (recebido: ${values.banco ?? "nada"}).`,
      );
    const result = await resetForProduction(pool, {
      currentAdminEmail: values["admin-atual"] ?? "",
      newAdminEmail: values["admin-email"] ?? "",
      newAdminName: values["admin-nome"] ?? "",
      newPassword: process.env.LIMPEZA_SENHA_NOVA ?? "",
      clinicName: values.clinica,
      legalName: values["razao-social"],
    });
    out(
      `\nLimpeza concluída: ${result.emptiedTables.length} tabelas esvaziadas. ` +
        `Entre com ${values["admin-email"]} e a senha nova.`,
    );
    out(
      "Confira no hPanel: SEED_DEMO_DATA=false, senão os dados demo voltam ao reiniciar a API.",
    );
  }
} catch (error) {
  if (error instanceof ProductionResetError) {
    process.stderr.write(`Erro: ${error.message}\n`);
    process.exitCode = 1;
  } else if (error instanceof z.ZodError) {
    process.stderr.write(`Dados inválidos:\n${z.prettifyError(error)}\n`);
    process.exitCode = 1;
  } else throw error;
} finally {
  await pool.end();
}
