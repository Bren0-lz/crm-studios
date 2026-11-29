import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../../app.js";
import { MemoryClinicRepository } from "../../memory-repository.js";

const clinicId = "11111111-1111-4111-8111-111111111111";
const actorId = "22222222-2222-4222-8222-222222222222";
const apps: Awaited<ReturnType<typeof buildApp>>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

// PG6: documentos paginados no servidor, sem o texto; o corpo só ao abrir.
describe("GET /documents/page", () => {
  it("pages 30 documents without the body, filters in the server and opens one complete", async () => {
    const repository = new MemoryClinicRepository();
    const app = await buildApp({ repository, logger: false });
    apps.push(app);
    const headers = {
      authorization: `Bearer ${app.jwt.sign({ sub: actorId, clinicId, role: "admin" })}`,
    };
    const [patient, other] = await repository.listPatients(clinicId);
    const contract = await repository.createDocumentTemplate(clinicId, {
      name: "Contrato paginado",
      kind: "contract",
      body: "Contrato de {{paciente_nome}} com a clínica {{clinica_nome}}.",
    });
    const consent = await repository.createDocumentTemplate(clinicId, {
      name: "Termo paginado",
      kind: "consent",
      body: "Termo de consentimento de {{paciente_nome}} para o atendimento.",
    });
    const ids: string[] = [];
    for (let index = 0; index < 30; index += 1)
      ids.push(
        (
          await repository.createIssuedDocument(clinicId, actorId, {
            patientId: patient!.id,
            templateId: index < 2 ? consent.id : contract.id,
            title: index < 2 ? "Termo do cliente" : `Contrato ${index}`,
          })
        ).id,
      );
    await repository.updateIssuedDocumentStatus(clinicId, ids[2]!, "issued");
    await repository.updateIssuedDocumentStatus(clinicId, ids[3]!, "issued");
    await repository.updateIssuedDocumentStatus(
      clinicId,
      ids[3]!,
      "cancelled",
      "Erro de digitação",
    );
    await repository.createIssuedDocument(clinicId, actorId, {
      patientId: other!.id,
      templateId: contract.id,
      title: "Contrato de outro cliente",
    });
    const get = async (url: string) => {
      const response = await app.inject({ method: "GET", url, headers });
      expect(response.statusCode).toBe(200);
      return response.json();
    };
    const scope = `patientId=${patient!.id}`;

    const first = await get(`/documents/page?${scope}&limit=25`);
    expect(first).toMatchObject({ total: 30, offset: 0, limit: 25 });
    expect(first.items).toHaveLength(25);
    for (const item of first.items) {
      expect(item).not.toHaveProperty("snapshotBody");
      expect(item).not.toHaveProperty("snapshotContent");
      expect(item).not.toHaveProperty("branding");
      expect(item.patientId).toBe(patient!.id);
    }
    const second = await get(`/documents/page?${scope}&offset=25&limit=25`);
    expect(second).toMatchObject({ total: 30, offset: 25 });
    expect(second.items).toHaveLength(5);
    const pagedIds = [...first.items, ...second.items].map(
      (item: { id: string }) => item.id,
    );
    expect(new Set(pagedIds)).toEqual(new Set(ids));

    expect(
      (await get(`/documents/page?${scope}&template=Termo%20paginado`)).total,
    ).toBe(2);
    expect((await get(`/documents/page?${scope}&search=termo`)).total).toBe(2);
    expect(
      (await get(`/documents/page?${scope}&situation=issued`)).items,
    ).toEqual([expect.objectContaining({ id: ids[2] })]);
    expect(
      (await get(`/documents/page?${scope}&situation=cancelled`)).items,
    ).toEqual([expect.objectContaining({ id: ids[3], status: "cancelled" })]);
    expect((await get(`/documents/page?${scope}&situation=draft`)).total).toBe(
      28,
    );
    // Sem cliente: a clínica inteira.
    expect((await get("/documents/page")).total).toBeGreaterThanOrEqual(31);

    expect(await get(`/documents/filter-options?${scope}`)).toEqual({
      total: 30,
      templateNames: ["Contrato paginado", "Termo paginado"],
    });

    // `/documents` continua devolvendo o array completo; com `patientId`, só os do cliente.
    const patientDocuments = await get(`/documents?${scope}`);
    expect(patientDocuments).toHaveLength(30);
    expect(patientDocuments[0]).toHaveProperty("snapshotBody");
    expect((await get("/documents")).length).toBeGreaterThanOrEqual(31);

    const opened = await get(`/documents/${ids[2]}`);
    expect(opened).toMatchObject({ id: ids[2], status: "issued" });
    expect(opened.snapshotBody).toContain("Contrato de");
    expect(opened.snapshotContent).toBeDefined();
    const missing = await app.inject({
      method: "GET",
      url: "/documents/99999999-9999-4999-8999-999999999999",
      headers,
    });
    expect(missing.statusCode).toBe(404);
  });
});
