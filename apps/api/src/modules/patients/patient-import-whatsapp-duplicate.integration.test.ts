import { describe, expect, it } from "vitest";
import { nextTestCpf } from "../../test-support/cpf.js";
import { authenticatedApp } from "../../test-support/legacy-fixtures.js";
import { testPatientContact } from "../../test-support/patient-contact.js";
import "../../test-support/legacy-setup.js";

const csvFile = (csv: string) => ({
  fileName: "clientes.csv",
  contentBase64: Buffer.from(csv).toString("base64"),
});

type PreviewRow = {
  line: number;
  status: string;
  fullName: string;
  duplicateOf?: Record<string, unknown>;
};

describe("importação de clientes: WhatsApp repetido", () => {
  it("trata WhatsApp igual ao de um cliente ou de outra linha como duplicado e não importa", async () => {
    const { app, token } = await authenticatedApp();
    const headers = { authorization: `Bearer ${token}` };
    try {
      const existing = await app.inject({
        method: "POST",
        url: "/patients",
        headers,
        payload: {
          fullName: "Vera Cadastrada",
          cpf: nextTestCpf(),
          tags: [],
          ...testPatientContact,
          phone: "11955570001",
          whatsapp: "11955579999",
        },
      });
      expect(existing.statusCode, existing.body).toBe(201);

      const file = csvFile(
        [
          "Nome;Telefone;CPF;WhatsApp",
          // Mesmo WhatsApp da Vera (com máscara e +55), telefone e CPF diferentes.
          `Wanda Repetida;11955570002;${nextTestCpf()};+55 (11) 95557-9999`,
          `Xavier Novo;11955570003;${nextTestCpf()};11955578888`,
          // Repete o WhatsApp da linha 3.
          `Yara Repetida;11955570004;${nextTestCpf()};11 95557-8888`,
          // Sem WhatsApp: nunca duplicada por WhatsApp.
          `Zeca Sem Whats;11955570005;${nextTestCpf()};`,
          `Zilda Sem Whats;11955570006;${nextTestCpf()};`,
        ].join("\n"),
      );

      const preview = await app.inject({
        method: "POST",
        url: "/patients/import/preview",
        headers,
        payload: file,
      });
      expect(preview.statusCode, preview.body).toBe(200);
      const body = preview.json() as {
        rows: PreviewRow[];
        totals: Record<string, number>;
      };
      expect(body.totals).toEqual({ valid: 3, error: 0, duplicate: 2 });
      const byName = (name: string) =>
        body.rows.find((row) => row.fullName === name)!;
      expect(byName("Wanda Repetida")).toMatchObject({
        status: "duplicate",
        duplicateOf: {
          kind: "existing",
          field: "whatsapp",
          patientId: existing.json().id,
          fullName: "Vera Cadastrada",
        },
      });
      expect(byName("Yara Repetida")).toMatchObject({
        status: "duplicate",
        duplicateOf: { kind: "row", field: "whatsapp", line: 3 },
      });
      expect(byName("Zeca Sem Whats").status).toBe("valid");
      expect(byName("Zilda Sem Whats").status).toBe("valid");

      const imported = await app.inject({
        method: "POST",
        url: "/patients/import",
        headers,
        payload: file,
      });
      expect(imported.json()).toEqual({
        created: 3,
        skipped: 2,
        errors: 0,
        updated: 0,
      });

      const names = (
        (
          await app.inject({ method: "GET", url: "/patients", headers })
        ).json() as { fullName: string }[]
      ).map((patient) => patient.fullName);
      expect(names).toEqual(
        expect.arrayContaining([
          "Vera Cadastrada",
          "Xavier Novo",
          "Zeca Sem Whats",
          "Zilda Sem Whats",
        ]),
      );
      expect(names).not.toContain("Wanda Repetida");
      expect(names).not.toContain("Yara Repetida");
    } finally {
      await app.close();
    }
  });
});
