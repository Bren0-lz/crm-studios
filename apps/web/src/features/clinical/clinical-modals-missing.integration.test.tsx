import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import {
  type Authorization,
  AuthorizationContext,
} from "../../authorization-context";
import "../../test-support/legacy-setup";
import { ClinicalMeasurementModal } from "./ClinicalMeasurementModal";
import { TherapeuticGoalModal } from "./TherapeuticGoalModal";
import { TreatmentClosureModal } from "./TreatmentClosureModal";

const authorization: Authorization = {
  user: null,
  checking: false,
  setUser: () => undefined,
  logout: () => undefined,
  can: () => true,
  canView: () => true,
  canEdit: () => true,
};
const patientId = "99999999-9999-4999-8999-999999999999";
const noop = () => undefined;

function mount(modal: ReactNode, title: string) {
  render(
    <AuthorizationContext.Provider value={authorization}>
      {modal}
    </AuthorizationContext.Provider>,
  );
  return screen.getByRole("dialog", { name: title });
}

function type(dialog: HTMLElement, label: string, value: string) {
  fireEvent.change(within(dialog).getByLabelText(label), {
    target: { value },
  });
}

// Botão principal desativado com "Falta: …" ligado por aria-describedby (QM14).
function expectMissing(button: HTMLElement, text: string) {
  expect(button).toBeDisabled();
  expect(button).toHaveAccessibleDescription(text);
}
function expectComplete(dialog: HTMLElement, button: HTMLElement) {
  expect(button).toBeEnabled();
  expect(button).not.toHaveAttribute("aria-describedby");
  expect(within(dialog).queryByText(/Falta:/)).not.toBeInTheDocument();
}

describe("clinical modals list what is missing (QM14)", () => {
  it("therapeutic goal", () => {
    const dialog = mount(
      <TherapeuticGoalModal
        patientId={patientId}
        onClose={noop}
        onSaved={noop}
      />,
      "Novo objetivo terapêutico",
    );
    const save = within(dialog).getByRole("button", {
      name: "Salvar objetivo",
    });
    expectMissing(save, "Falta: Objetivo.");
    type(dialog, "Objetivo", "Subir escadas sem dor");
    expectComplete(dialog, save);
  });

  it("treatment closure", () => {
    const dialog = mount(
      <TreatmentClosureModal
        patientId={patientId}
        onClose={noop}
        onSaved={noop}
      />,
      "Encerramento do tratamento",
    );
    const save = within(dialog).getByRole("button", {
      name: "Registrar encerramento",
    });
    expectMissing(save, "Falta: Resumo do tratamento (pelo menos 10 caracteres).");
    type(dialog, "Resumo do tratamento", "Curto");
    expectMissing(save, "Falta: Resumo do tratamento (pelo menos 10 caracteres).");
    type(dialog, "Resumo do tratamento", "Alta com ganho funcional completo");
    expectComplete(dialog, save);
  });

  it("clinical measurement", () => {
    const dialog = mount(
      <ClinicalMeasurementModal
        patientId={patientId}
        goals={[]}
        onClose={noop}
        onSaved={noop}
      />,
      "Nova medição física",
    );
    const save = within(dialog).getByRole("button", {
      name: "Registrar medição",
    });
    expectMissing(save, "Falta: Medida, Unidade.");
    type(dialog, "Medida", "Flexão de joelho");
    expectMissing(save, "Falta: Unidade.");
    type(dialog, "Unidade", "graus");
    expectComplete(dialog, save);
  });
});
