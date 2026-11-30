import { describe, expect, it } from "vitest";
import {
  DASHBOARD_BACKUP_MAX_DAYS,
  dashboardBackupFilterSchema,
  periodDays,
} from "./model.js";

describe("backup do painel em Excel (EN13)", () => {
  it("conta os dias do período com as duas pontas", () => {
    expect(periodDays("2026-11-01", "2026-11-01")).toBe(1);
    expect(periodDays("2026-11-01", "2026-12-01")).toBe(31);
    expect(periodDays("2026-02-01", "2026-03-01")).toBe(29);
  });

  it("aceita até 31 dias e recusa período maior ou invertido", () => {
    expect(DASHBOARD_BACKUP_MAX_DAYS).toBe(31);
    expect(
      dashboardBackupFilterSchema.parse({
        from: "2026-11-01",
        to: "2026-12-01",
      }),
    ).toEqual({ from: "2026-11-01", to: "2026-12-01" });
    const tooLong = dashboardBackupFilterSchema.safeParse({
      from: "2026-11-01",
      to: "2026-12-02",
    });
    expect(tooLong.success).toBe(false);
    expect(tooLong.error?.issues[0]?.message).toBe(
      "Escolha um período de até 31 dias para o backup.",
    );
    expect(
      dashboardBackupFilterSchema.safeParse({
        from: "2026-11-10",
        to: "2026-11-01",
      }).success,
    ).toBe(false);
    expect(
      dashboardBackupFilterSchema.safeParse({ from: "2026-11-01" }).success,
    ).toBe(false);
  });
});
