import { randomUUID } from "node:crypto";
import type { ClinicRepository } from "../repository.js";
import { sellSessionForAppointment } from "./commission-billing.js";
import { nextTestCpf } from "./cpf.js";

/**
 * Gera comissões de verdade (regra de 10%, atendimento concluído com sessão vendida) na
 * competência `competence` (AAAA-MM): `counts[i]` atendimentos para o i-ésimo profissional,
 * cada um num dia/horário diferente. Devolve os profissionais e as comissões geradas.
 */
export async function seedCommissions(
  repository: ClinicRepository,
  clinicId: string,
  actorUserId: string,
  competence: string,
  counts: readonly number[],
  prefix = "Pg4",
) {
  const room = await repository.createRoom(clinicId, {
    name: `${prefix} sala ${randomUUID().slice(0, 8)}`,
    capacity: 1,
  });
  const service = await repository.createService(clinicId, {
    name: `${prefix} serviço ${randomUUID().slice(0, 8)}`,
    durationMinutes: 30,
  });
  const professionals = [];
  for (const [index, count] of counts.entries()) {
    const professional = await repository.createProfessional(clinicId, {
      fullName: `${prefix} Profissional ${String.fromCharCode(65 + index)}`,
      crefito: randomUUID().slice(0, 12),
      specialty: "Pilates",
      color: "#547A6B",
    });
    professionals.push(professional);
    await repository.createCommissionRule(clinicId, {
      professionalId: professional.id,
      percentage: 10,
      effectiveFrom: `${competence}-01`,
    });
    for (let slot = 0; slot < count; slot += 1) {
      const day = String(1 + (slot % 28)).padStart(2, "0");
      const hour = String(10 + index * 3 + Math.floor(slot / 28)).padStart(
        2,
        "0",
      );
      // Um cliente por atendimento: cada um consome a própria sessão vendida.
      const patient = await repository.createPatient(clinicId, {
        cpf: nextTestCpf(),
        fullName: `${prefix} cliente da comissão`,
        phone: "11988887777",
        tags: [],
      });
      const appointment = await repository.createAppointment(clinicId, {
        patientId: patient.id,
        professionalId: professional.id,
        roomId: room.id,
        serviceId: service.id,
        startsAt: `${competence}-${day}T${hour}:00:00Z`,
        visitType: "regular",
        notes: "",
      });
      await sellSessionForAppointment(
        repository,
        clinicId,
        actorUserId,
        appointment,
        10_000,
      );
      await repository.updateAppointmentStatus(
        clinicId,
        appointment.id,
        "completed",
      );
    }
  }
  const commissions = await repository.generateCommissions(
    clinicId,
    competence,
    actorUserId,
  );
  return { professionals, commissions };
}
