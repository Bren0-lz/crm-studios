import { describe, expect, it } from "vitest";
import {
  buildPlanMetrics,
  filterPlanPage,
  planPageQuerySchema,
  planRenewalInfo,
} from "./page.js";
import type { PatientPlan } from "./types.js";

const plan = (overrides: Partial<PatientPlan>): PatientPlan =>
  ({
    id: "a",
    patientName: "Helena Almeida",
    kind: "fixed_package",
    totalSessions: 8,
    remainingSessions: 5,
    validFrom: "2026-01-01",
    validUntil: "2026-01-31",
    firstDueDate: "2026-01-05",
    status: "active",
    autoRenew: false,
    createdAt: "2026-01-01T12:00:00.000Z",
    ...overrides,
  }) as PatientPlan;

describe("plan page (PG5)", () => {
  it("parses the query with defaults and ignores empty parameters", () => {
    expect(planPageQuerySchema.parse({ search: "", patientId: "" })).toEqual({
      status: "all",
      offset: 0,
      limit: 25,
    });
    expect(() => planPageQuerySchema.parse({ status: "other" })).toThrow();
  });

  it("resolves the renewal of each row", () => {
    expect(planRenewalInfo(plan({}))).toEqual({ kind: "manual" });
    expect(planRenewalInfo(plan({ autoRenew: true }))).toEqual({
      kind: "automatic",
      validFrom: "2026-02-01",
    });
    expect(
      planRenewalInfo(plan({ renewedByPlanId: "b" }), "2026-02-01"),
    ).toEqual({ kind: "renewed", validFrom: "2026-02-01" });
    expect(planRenewalInfo(plan({ renewedByPlanId: "b" }))).toEqual({
      kind: "renewed",
    });
  });

  it("filters, sorts with a stable tie-break and counts like the SQL", () => {
    const plans = [
      plan({ id: "a", patientName: "Viviane Araújo" }),
      plan({ id: "c", patientName: "Ana", remainingSessions: 0 }),
      plan({ id: "b", patientName: "Bia", sourceTabId: "t" }),
    ];
    expect(
      filterPlanPage(plans, { status: "all" }, "2026-01-10").map(
        (item) => item.id,
      ),
    ).toEqual(["c", "b", "a"]);
    expect(
      filterPlanPage(
        plans,
        { status: "all", search: "VIVIANE araujo" },
        "2026-01-10",
      ).map((item) => item.id),
    ).toEqual(["a"]);
    const metrics = buildPlanMetrics(plans, plans, undefined, "2026-01-10");
    expect(metrics).toMatchObject({
      total: 3,
      activePlans: 1,
      availableSessions: 5,
      lowBalance: 1,
    });
    expect(metrics.counts).toMatchObject({
      all: 3,
      active: 1,
      exhausted: 1,
      tab_credit: 1,
      expiring: 0,
    });
  });
});
