import { describe, expect, it } from "vitest";
import { formatPaymentHistoryForWhatsApp } from "../index.js";

const base = {
  installmentNumber: 1,
  installmentCount: 1,
  overdue: false,
};

describe("histórico de pagamentos para o WhatsApp", () => {
  it("lista pagas, em aberto e vencidas, tira as canceladas e soma o atraso", () => {
    const text = formatPaymentHistoryForWhatsApp(
      { fullName: "Helena Almeida" },
      [
        {
          ...base,
          description: "Pilates 2x · 1/3",
          installmentCount: 3,
          amountInCents: 16000,
          dueDate: "2026-09-05",
          status: "paid",
        },
        {
          ...base,
          description: "Pilates 2x · 2/3",
          installmentNumber: 2,
          installmentCount: 3,
          amountInCents: 16000,
          dueDate: "2026-10-05",
          status: "open",
          overdue: true,
        },
        {
          ...base,
          description: "Avaliação",
          amountInCents: 123456,
          dueDate: "2025-12-01",
          status: "open",
          overdue: true,
        },
        {
          ...base,
          description: "Comanda",
          amountInCents: 5000,
          dueDate: "2026-11-02",
          status: "cancelled",
        },
        {
          ...base,
          description: "Pilates 2x · 3/3",
          installmentNumber: 3,
          installmentCount: 3,
          amountInCents: 16000,
          dueDate: "2026-11-05",
          status: "open",
        },
      ],
      { today: "2026-11-29" },
    );
    expect(text).toBe(
      [
        "*Helena Almeida*",
        "• Pilates 2x · 1/3 — R$ 160,00 — vence 05/set — Paga",
        "• Pilates 2x · 2/3 — R$ 160,00 — vence 05/out — Vencida",
        "• Avaliação — R$ 1.234,56 — vence 01/dez/2025 — Vencida",
        "• Pilates 2x · 3/3 — R$ 160,00 — vence 05/nov — Em aberto",
        "*Total em atraso: R$ 1.394,56*",
      ].join("\n"),
    );
  });

  it("mostra a parcela de origem do saldo e o atraso zerado", () => {
    const text = formatPaymentHistoryForWhatsApp(
      { fullName: " Bia " },
      [
        {
          ...base,
          description: "Mensalidade",
          installmentNumber: 4,
          installmentCount: 3,
          balanceOfInstallment: 2,
          amountInCents: 4000,
          dueDate: "2026-03-10",
          status: "open",
        },
        {
          ...base,
          description: "Taxa",
          amountInCents: 1000,
          dueDate: "2026-03-01",
          status: "cancelled",
          overdue: true,
        },
      ],
      { today: "2026-03-01" },
    );
    expect(text).toBe(
      [
        "*Bia*",
        "• Mensalidade · 2/3 — R$ 40,00 — vence 10/mar — Em aberto",
        "*Total em atraso: R$ 0,00*",
      ].join("\n"),
    );
  });
});
