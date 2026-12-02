import { MISSING_PHONE_TAG } from "@crm/contracts";
import { describe, expect, it } from "vitest";
import { nextTestCpf } from "../../test-support/cpf.js";
import { authenticatedApp } from "../../test-support/legacy-fixtures.js";
import { testPatientContact } from "../../test-support/patient-contact.js";
import "../../test-support/legacy-setup.js";

const csvFile = (csv: string) => ({
  fileName: "clientes.csv",
  contentBase64: Buffer.from(csv).toString("base64"),
});

type Listed = {
  id: string;
  fullName: string;
  phone: string;
  tags: string[];
};

describe("cliente importado sem telefone", () => {
  it("entra com a etiqueta 'Falta telefone', que sai quando o telefone é preenchido", async () => {
    const { app, token } = await authenticatedApp();
    const headers = { authorization: `Bearer ${token}` };
    const cpfs = [nextTestCpf(), nextTestCpf(), nextTestCpf()];
    try {
      const file = csvFile(
        [
          "Nome;Telefone;CPF;WhatsApp;Contato de emergência;Telefone de emergência;E-mail",
          `Rita Sem Fone;;${cpfs[0]};11955580001;Mãe;11955580011;rita@example.com`,
          `Sara Sem Fone;;${cpfs[1]};11955580002;Pai;11955580012;sara@example.com`,
          `Tito Com Fone;11955580003;${cpfs[2]};11955580003;Irmã;11955580013;tito@example.com`,
        ].join("\n"),
      );
      // Dois sem telefone na mesma planilha não são duplicados entre si.
      const preview = await app.inject({
        method: "POST",
        url: "/patients/import/preview",
        headers,
        payload: file,
      });
      expect(preview.json().totals).toEqual({
        valid: 3,
        error: 0,
        duplicate: 0,
      });

      const imported = await app.inject({
        method: "POST",
        url: "/patients/import",
        headers,
        payload: file,
      });
      expect(imported.json()).toEqual({
        created: 3,
        skipped: 0,
        errors: 0,
        updated: 0,
      });

      const listed = (
        await app.inject({ method: "GET", url: "/patients", headers })
      ).json() as Listed[];
      const byName = (name: string) =>
        listed.find((patient) => patient.fullName === name)!;
      const rita = byName("Rita Sem Fone");
      expect(rita.phone).toBe("");
      expect(rita.tags).toEqual([MISSING_PHONE_TAG]);
      expect(byName("Sara Sem Fone").tags).toEqual([MISSING_PHONE_TAG]);
      expect(byName("Tito Com Fone").tags).toEqual([]);

      // Filtro da lista paginada pela etiqueta.
      const page = await app.inject({
        method: "GET",
        url: `/patients/page?tags=${encodeURIComponent(MISSING_PHONE_TAG)}`,
        headers,
      });
      expect(
        (page.json().items as Listed[]).map((patient) => patient.fullName).sort(),
      ).toEqual(["Rita Sem Fone", "Sara Sem Fone"]);

      const payload = {
        fullName: "Rita Sem Fone",
        cpf: cpfs[0],
        email: "rita@example.com",
        tags: [],
        ...testPatientContact,
      };
      // Segue editável sem telefone.
      const keptEmpty = await app.inject({
        method: "PUT",
        url: `/patients/${rita.id}`,
        headers,
        payload: { ...payload, phone: "" },
      });
      expect(keptEmpty.statusCode, keptEmpty.body).toBe(200);
      expect(keptEmpty.json().tags).toEqual([MISSING_PHONE_TAG]);

      const filled = await app.inject({
        method: "PUT",
        url: `/patients/${rita.id}`,
        headers,
        payload: { ...payload, phone: "11955580001" },
      });
      expect(filled.statusCode, filled.body).toBe(200);
      expect(filled.json().tags).toEqual([]);

      // Telefone gravado não pode ser apagado.
      const cleared = await app.inject({
        method: "PUT",
        url: `/patients/${rita.id}`,
        headers,
        payload: { ...payload, phone: "" },
      });
      expect(cleared.statusCode).toBe(400);
      expect(cleared.json()).toMatchObject({ code: "PATIENT_PHONE_REQUIRED" });

      // Cadastro manual continua exigindo o telefone.
      const manual = await app.inject({
        method: "POST",
        url: "/patients",
        headers,
        payload: { ...payload, fullName: "Ulisses Manual", cpf: nextTestCpf(), phone: "" },
      });
      expect(manual.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });
});
