import { describe, expect, it } from "vitest";
import {
  buildDocumentFilterOptions,
  documentPageQuerySchema,
  documentSituation,
  filterDocumentPage,
  issuedDocumentSummary,
} from "./page.js";
import type { IssuedDocument } from "./types.js";

const at = new Date("2026-11-20T12:00:00.000Z");
const base = {
  clinicId: "c-1",
  templateId: "t-1",
  templateVersion: 1,
  templateName: "Contrato padrão",
  title: "Contrato",
  patientName: "Lúcia Andrade",
  snapshotBody: "Texto",
  snapshotContent: { type: "doc", content: [] },
  branding: { name: "Estúdio" },
  createdAt: "2026-11-01T12:00:00.000Z",
  updatedAt: "2026-11-01T12:00:00.000Z",
} as unknown as Omit<IssuedDocument, "id" | "status">;
const link = {
  token: "x".repeat(32),
  createdAt: "2026-11-10T12:00:00.000Z",
  createdByName: "Equipe",
  viewCount: 0,
};

describe("document page (PG6)", () => {
  it("derives the list situation from the status and the signature", () => {
    const doc = (extra: Partial<IssuedDocument>) =>
      ({ ...base, id: "d", status: "issued", ...extra }) as IssuedDocument;
    expect(documentSituation(doc({ status: "draft" }), at)).toBe("draft");
    expect(documentSituation(doc({ status: "cancelled" }), at)).toBe(
      "cancelled",
    );
    expect(documentSituation(doc({}), at)).toBe("issued");
    expect(
      documentSituation(
        doc({ signatureLink: { ...link, expiresAt: "2026-11-30T12:00:00Z" } }),
        at,
      ),
    ).toBe("link_active");
    expect(
      documentSituation(
        doc({ signatureLink: { ...link, expiresAt: "2026-11-15T12:00:00Z" } }),
        at,
      ),
    ).toBe("link_expired");
    expect(
      documentSituation(
        doc({
          signatureLink: {
            ...link,
            expiresAt: "2026-11-15T12:00:00Z",
            signedAt: "2026-11-12T12:00:00Z",
          },
        }),
        at,
      ),
    ).toBe("signed");
  });

  it("filters by every search word without accents, situation and template, newest first", () => {
    const documents = [
      { ...base, id: "a", status: "draft" },
      {
        ...base,
        id: "b",
        status: "issued",
        templateName: "Termo",
        createdAt: "2026-11-02T12:00:00.000Z",
      },
      { ...base, id: "c", status: "draft", patientName: "Bruno Lima" },
    ] as IssuedDocument[];
    const ids = (filter: Parameters<typeof filterDocumentPage>[1]) =>
      filterDocumentPage(documents, filter, at).map((item) => item.id);
    expect(ids({})).toEqual(["b", "c", "a"]);
    expect(ids({ search: "lucia contrato" })).toEqual(["b", "a"]);
    expect(ids({ search: "lucia termo" })).toEqual(["b"]);
    expect(ids({ situation: "draft" })).toEqual(["c", "a"]);
    expect(ids({ template: "Termo" })).toEqual(["b"]);
    expect(buildDocumentFilterOptions(documents)).toEqual({
      total: 3,
      templateNames: ["Contrato padrão", "Termo"],
    });
  });

  it("drops the body, content and branding from the list row", () => {
    const summary = issuedDocumentSummary({
      ...base,
      id: "a",
      status: "draft",
    } as IssuedDocument);
    expect(summary).not.toHaveProperty("snapshotBody");
    expect(summary).not.toHaveProperty("snapshotContent");
    expect(summary).not.toHaveProperty("branding");
    expect(summary).toMatchObject({ id: "a", title: "Contrato" });
  });

  it("parses the query ignoring empty parameters", () => {
    expect(
      documentPageQuerySchema.parse({
        search: "",
        situation: "",
        template: "",
      }),
    ).toEqual({ offset: 0, limit: 25 });
    expect(() =>
      documentPageQuerySchema.parse({ situation: "unknown" }),
    ).toThrow();
  });
});
