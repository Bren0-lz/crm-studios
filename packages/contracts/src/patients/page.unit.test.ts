import { describe, expect, it } from "vitest";
import {
  buildPatientFilterOptions,
  patientPageFilterSchema,
  patientPageQuerySchema,
} from "./page.js";

describe("patient page query (PG2)", () => {
  it("defaults to the first page of 25 ordered by name and ignores empty params", () => {
    expect(
      patientPageQuerySchema.parse({ search: "", status: "", segment: "" }),
    ).toEqual({ offset: 0, limit: 25, sort: "name_asc" });
  });

  it("reads tags as a list, the record filter and the subscribers flag", () => {
    expect(
      patientPageFilterSchema.parse({
        tags: "VIP,Falta CPF",
        record: "birthday_month",
        withoutGroup: "true",
        sort: "newest",
        city: "Contagem",
      }),
    ).toEqual({
      tags: ["VIP", "Falta CPF"],
      record: "birthday_month",
      withoutGroup: true,
      sort: "newest",
      city: "Contagem",
    });
    expect(() => patientPageQuerySchema.parse({ limit: "101" })).toThrow();
    expect(() => patientPageQuerySchema.parse({ sort: "random" })).toThrow();
  });

  it("builds sorted distinct profile options", () => {
    expect(
      buildPatientFilterOptions([
        { city: "Contagem", interests: ["Postura", "Dança"] },
        { city: "Belo Horizonte", neighborhood: "Centro" },
        { city: "Contagem", interests: ["Postura"] },
      ]),
    ).toEqual({
      city: ["Belo Horizonte", "Contagem"],
      neighborhood: ["Centro"],
      occupation: [],
      source: [],
      level: [],
      interest: ["Dança", "Postura"],
    });
  });
});
