import { randomUUID } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { patientInputSchema } from "@crm/contracts";
import { MemoryClinicRepository } from "../../../memory-repository.js";
import { MysqlClinicRepository } from "../../../mysql-repository.js";
import type { ClinicRepository } from "../../../repository.js";
import { nextTestCpf } from "../../../test-support/cpf.js";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../test-support/mysql-database.js";

const clinicId = "11111111-1111-4111-8111-111111111111";
const actorId = "22222222-2222-4222-8222-222222222222";
const signature = {
  signerName: "Responsável pelo contrato",
  signerCpf: "52998224725",
  accepted: true as const,
  signatureImage: "data:image/png;base64,cG5n",
};

// PG6: documentos paginados no servidor (busca, situação, modelo, cliente), sem o texto.
for (const storage of ["memory", "mysql"] as const) {
  describe.skipIf(storage === "mysql" && !process.env.TEST_DATABASE_URL)(
    `${storage}: documentos paginados (PG6)`,
    () => {
      let repository: ClinicRepository;
      let database: TestDatabase | undefined;
      beforeAll(async () => {
        if (storage === "mysql") {
          database = await createTestDatabase("pg6");
          repository = new MysqlClinicRepository(database.pool);
        }
      }, 60_000);
      beforeEach(() => {
        if (storage === "memory") repository = new MemoryClinicRepository();
      });
      afterEach(() => vi.useRealTimers());
      afterAll(async () => {
        await database?.drop();
      });

      it("pagina 30 documentos com o total dos mesmos filtros e abre o documento completo", async () => {
        const tag = randomUUID().slice(0, 8);
        const patient = (fullName: string) =>
          repository.createPatient(
            clinicId,
            patientInputSchema.parse({
              cpf: nextTestCpf(),
              fullName,
              phone: "11988887777",
              whatsapp: "11988887777",
              emergencyContactName: "Contato",
              emergencyContactPhone: "11988887777",
              emergencyContactWhatsapp: "11988887777",
            }),
          );
        const cecilia = await patient(`Cecília Documento ${tag}`);
        const bruno = await patient(`Bruno Documento ${tag}`);
        const contract = await repository.createDocumentTemplate(clinicId, {
          name: `Contrato PG6 ${tag}`,
          kind: "contract",
          body: "Contrato de {{paciente_nome}} com as condições acordadas.",
        });
        const consent = await repository.createDocumentTemplate(clinicId, {
          name: `Termo PG6 ${tag}`,
          kind: "consent",
          body: "Termo de consentimento de {{paciente_nome}} para o atendimento.",
        });
        const ids: string[] = [];
        for (let index = 0; index < 30; index += 1)
          ids.push(
            (
              await repository.createIssuedDocument(clinicId, actorId, {
                patientId: cecilia.id,
                templateId: index < 2 ? consent.id : contract.id,
                title: index < 2 ? "Termo do cliente" : `Contrato ${index}`,
              })
            ).id,
          );
        const other = await repository.createIssuedDocument(clinicId, actorId, {
          patientId: bruno.id,
          templateId: contract.id,
          title: "Contrato de outro cliente",
        });
        for (const id of ids.slice(2, 8))
          await repository.updateIssuedDocumentStatus(clinicId, id, "issued");
        await repository.updateIssuedDocumentStatus(
          clinicId,
          ids[3]!,
          "cancelled",
          "Erro de digitação",
        );
        await repository.recordDocumentSignature(clinicId, actorId, ids[7]!, {
          signedOn: "2026-11-01",
          responsibleName: "Equipe responsável",
          fileName: "assinado.pdf",
          mimeType: "application/pdf",
          sizeInBytes: 9,
          contentBase64: "JVBERi0xLjcK",
        });
        const signed = await repository.createDocumentSignatureLink(
          clinicId,
          actorId,
          ids[6]!,
        );
        await repository.signPublicDocument(signed!.token, signature, {});
        // Link vencido: no MySQL a validade volta no tempo; na memória, o relógio avança.
        await repository.createDocumentSignatureLink(
          clinicId,
          actorId,
          ids[5]!,
        );
        if (database)
          await database.pool.query(
            `UPDATE document_signature_links
             SET created_at = DATE_SUB(NOW(6), INTERVAL 60 DAY),
                 expires_at = DATE_SUB(NOW(6), INTERVAL 30 DAY)
             WHERE document_id = $1`,
            [ids[5]],
          );
        else {
          vi.useFakeTimers({ toFake: ["Date"] });
          vi.setSystemTime(new Date(Date.now() + 90 * 86_400_000));
        }
        await repository.createDocumentSignatureLink(
          clinicId,
          actorId,
          ids[4]!,
        );

        const scope = { patientId: cecilia.id };
        const first = await repository.listIssuedDocumentPage(clinicId, {
          ...scope,
          offset: 0,
          limit: 25,
        });
        expect(first).toMatchObject({ total: 30, offset: 0, limit: 25 });
        expect(first.items).toHaveLength(25);
        for (const item of first.items) {
          expect(item).not.toHaveProperty("snapshotBody");
          expect(item).not.toHaveProperty("snapshotContent");
          expect(item).not.toHaveProperty("branding");
          expect(item.patientName).toBe(cecilia.fullName);
        }
        const second = await repository.listIssuedDocumentPage(clinicId, {
          ...scope,
          offset: 25,
          limit: 25,
        });
        expect(second.total).toBe(30);
        expect(second.items).toHaveLength(5);
        const paged = [...first.items, ...second.items];
        expect(new Set(paged.map((item) => item.id))).toEqual(new Set(ids));
        // Mais recentes primeiro, desempate estável pelo id.
        expect(
          paged.every(
            (item, index) =>
              index === 0 || paged[index - 1]!.createdAt >= item.createdAt,
          ),
        ).toBe(true);

        const page = (filter: Record<string, string>) =>
          repository.listIssuedDocumentPage(clinicId, {
            ...scope,
            ...filter,
            offset: 0,
            limit: 25,
          });
        const idsOf = async (filter: Record<string, string>) =>
          (await page(filter)).items.map((item) => item.id).sort();
        expect(await idsOf({ situation: "issued" })).toEqual([ids[2]]);
        expect(await idsOf({ situation: "cancelled" })).toEqual([ids[3]]);
        expect(await idsOf({ situation: "link_active" })).toEqual([ids[4]]);
        expect(await idsOf({ situation: "link_expired" })).toEqual([ids[5]]);
        expect(await idsOf({ situation: "signed" })).toEqual(
          [ids[6]!, ids[7]!].sort(),
        );
        expect((await page({ situation: "draft" })).total).toBe(24);
        expect((await page({ template: consent.name })).total).toBe(2);
        expect((await page({ search: "termo" })).total).toBe(2);
        // Sem acento, por partes do nome e em qualquer campo.
        expect((await page({ search: `cecilia ${tag}` })).total).toBe(30);
        expect((await page({ search: `cecilia ${tag} termo` })).total).toBe(2);
        expect((await page({ search: "100%" })).total).toBe(0);

        const clinicPage = await repository.listIssuedDocumentPage(clinicId, {
          offset: 0,
          limit: 100,
        });
        expect(clinicPage.items.map((item) => item.id)).toContain(other.id);

        expect(
          await repository.getDocumentFilterOptions(clinicId, scope),
        ).toEqual({
          total: 30,
          templateNames: [contract.name, consent.name],
        });

        const patientDocuments = await repository.listIssuedDocuments(
          clinicId,
          cecilia.id,
        );
        expect(patientDocuments).toHaveLength(30);
        expect(patientDocuments[0]!.snapshotBody).toBeTruthy();

        const opened = await repository.getIssuedDocument(clinicId, ids[4]!);
        expect(opened).toMatchObject({
          id: ids[4],
          status: "issued",
          signatureLink: expect.objectContaining({ viewCount: 0 }),
        });
        expect(opened!.snapshotBody).toContain(cecilia.fullName);
        expect(
          await repository.getIssuedDocument(clinicId, randomUUID()),
        ).toBeNull();
        expect(
          await repository.getIssuedDocument(
            "99999999-9999-4999-8999-999999999999",
            ids[4]!,
          ),
        ).toBeNull();
      });
    },
  );
}
