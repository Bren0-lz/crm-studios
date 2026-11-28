import type { PatientPlan } from "@crm/contracts";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import "../../test-support/legacy-setup";
import { PlanCard } from "./PlanCard";

const plan = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  clinicId: "11111111-1111-4111-8111-111111111111",
  patientId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  patientName: "Helena Almeida",
  serviceId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  serviceName: "Pilates",
  services: [
    {
      serviceId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      serviceName: "Pilates",
      totalSessions: 8,
      remainingSessions: 8,
      totalValueInCents: 30000,
    },
  ],
  name: "Mensal 2x",
  kind: "fixed_package",
  totalSessions: 8,
  remainingSessions: 8,
  validFrom: "2026-11-10",
  validUntil: "2026-12-09",
  totalValueInCents: 30000,
  installments: 1,
  firstDueDate: "2026-11-20",
  status: "active",
  autoRenew: false,
  createdAt: "2026-11-10T12:00:00.000Z",
  updatedAt: "2026-11-10T12:00:00.000Z",
} as unknown as PatientPlan;

describe("plan card with renegotiated installments", () => {
  it("shows the open renegotiation instead of a paid-off plan", () => {
    // Parcela única paga e duas parcelas de renegociação de R$ 220 em aberto (resumo da API).
    render(
      <PlanCard
        plan={{
          ...plan,
          paymentSummary: {
            installmentCount: 3,
            paidCount: 1,
            openCount: 2,
            overdueCount: 0,
            paidInCents: 30000,
            openInCents: 44000,
          },
        }}
        plans={[plan]}
        title="Mensal 2x"
      />,
    );
    expect(
      screen.getByText(/1 de 3 pagas · R\$\s440,00 em aberto/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/quitado/)).not.toBeInTheDocument();
  });
});
