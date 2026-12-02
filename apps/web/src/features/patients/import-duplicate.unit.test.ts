import { describe, expect, it } from "vitest";
import { describeImportDuplicate } from "./model";

describe("motivo do duplicado na prévia da importação", () => {
  it("cita o WhatsApp repetido, de cliente cadastrado ou de outra linha", () => {
    expect(
      describeImportDuplicate({
        kind: "existing",
        field: "whatsapp",
        patientId: "p1",
        fullName: "Vera Cadastrada",
      }),
    ).toBe("Já cadastrado: Vera Cadastrada (mesmo WhatsApp)");
    expect(
      describeImportDuplicate({ kind: "row", field: "whatsapp", line: 3 }),
    ).toBe("Repete a linha 3 (mesmo WhatsApp)");
    expect(
      describeImportDuplicate({ kind: "row", field: "phone", line: 2 }),
    ).toBe("Repete a linha 2 (mesmo telefone)");
  });
});
