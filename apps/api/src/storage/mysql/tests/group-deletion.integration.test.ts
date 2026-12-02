import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../../app.js";
import { MemoryClinicRepository } from "../../../memory-repository.js";
import { MysqlClinicRepository } from "../../../mysql-repository.js";
import type { ClinicRepository } from "../../../repository.js";
import { nextTestCpf } from "../../../test-support/cpf.js";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../test-support/mysql-database.js";

const clinicId = "11111111-1111-4111-8111-111111111111";
const actorId = "22222222-2222-4222-8222-222222222222";

for (const storage of ["memory", "mysql"] as const) {
  describe.skipIf(storage === "mysql" && !process.env.TEST_DATABASE_URL)(
    `${storage}: excluir turma`,
    () => {
      let database: TestDatabase | undefined;
      let repository: ClinicRepository;
      let app: Awaited<ReturnType<typeof buildApp>>;

      beforeAll(async () => {
        if (storage === "mysql") {
          database = await createTestDatabase("group_delete");
          repository = new MysqlClinicRepository(database.pool);
        } else {
          repository = new MemoryClinicRepository();
        }
        app = await buildApp({ repository, logger: false });
      }, 60_000);

      afterAll(async () => {
        await app?.close();
        await database?.drop();
      });

      it("requires permission and branch access, then releases sessions and keeps records", async () => {
        const [service] = await repository.listServices(clinicId);
        const [professional] = await repository.listProfessionals(clinicId);
        const rooms = await repository.listRooms(clinicId);
        const input = {
          serviceId: service!.id,
          professionalId: professional!.id,
          roomId: rooms.find((room) => room.capacity >= 2)!.id,
          capacity: 2,
          weeklySlots: [{ weekday: 0, startTime: "21:00", endTime: "22:00" }],
        };
        const group = await repository.createGroupClass(clinicId, input);
        const createPatient = (fullName: string) =>
          repository.createPatient(clinicId, {
            cpf: nextTestCpf(),
            fullName,
            phone: "11988887777",
            tags: [],
          });
        const first = await createPatient("Primeira Aluna");
        const second = await createPatient("Segunda Aluna");
        const waiting = await createPatient("Cliente em Espera");
        const enroll = (patientId: string) =>
          repository.createGroupEnrollment(clinicId, {
            groupId: group.id,
            patientId,
          });
        const enrollment = await enroll(first.id);
        await enroll(second.id);
        const queued = await enroll(waiting.id);
        expect(queued.status).toBe("waitlisted");

        const from = new Date().toISOString();
        const until = new Date(Date.now() + 28 * 86_400_000).toISOString();
        const load = () => repository.getGroupWorkspace(clinicId, from, until);
        const [firstSession, nextSession] = (await load()).sessions.filter(
          (session) => session.groupId === group.id,
        );
        await repository.recordGroupAttendance(
          clinicId,
          actorId,
          firstSession!.id,
          first.id,
          { status: "excused_absence" },
        );
        await repository.completeGroupSession(clinicId, firstSession!.id);
        const credit = (await load()).replacementCredits.find(
          (item) => item.sourceSessionId === firstSession!.id,
        )!;
        const replacement = await repository.bookReplacement(
          clinicId,
          actorId,
          {
            creditId: credit.id,
            sessionId: nextSession!.id,
          },
        );

        const manager = await repository.createAdminUser(
          clinicId,
          actorId,
          {
            fullName: "Usuária de Turmas",
            email: "delete-group@example.com",
            password: "Password123",
            role: "user",
            permissions: ["groups.view", "groups.update"],
          },
          "unused-hash",
        );
        const adminHeaders = {
          authorization: `Bearer ${app.jwt.sign({ sub: actorId, clinicId, role: "admin" })}`,
        };
        const url = `/groups/${group.id}`;
        expect(
          (
            await app.inject({
              method: "DELETE",
              url,
              headers: {
                authorization: `Bearer ${app.jwt.sign({ sub: manager.id, clinicId, role: "user" })}`,
              },
            })
          ).statusCode,
        ).toBe(403);
        const otherBranch = await repository.saveBranch(clinicId, actorId, {
          name: "Outra filial",
        });
        const branchDenied = await app.inject({
          method: "DELETE",
          url,
          headers: { ...adminHeaders, "X-Branch-Id": otherBranch!.id },
        });
        expect(branchDenied.json().code).toBe("BRANCH_ACCESS_DENIED");

        const deleted = await app.inject({
          method: "DELETE",
          url,
          headers: adminHeaders,
        });
        expect(deleted.statusCode).toBe(200);
        expect(deleted.json()).toEqual({ id: group.id, name: group.name });

        const workspace = await load();
        expect(
          workspace.groups.find((item) => item.id === group.id),
        ).toMatchObject({
          active: false,
          activeEnrollments: 0,
          waitlistCount: 0,
        });
        expect(
          workspace.enrollments.find((item) => item.id === enrollment.id),
        ).toMatchObject({
          status: "cancelled",
          endedOn: expect.any(String),
        });
        expect(
          workspace.enrollments.find((item) => item.id === queued.id),
        ).toMatchObject({
          status: "cancelled",
        });
        expect(
          workspace.sessions.find((item) => item.id === firstSession!.id),
        ).toMatchObject({
          status: "completed",
        });
        expect(
          workspace.attendance.find(
            (item) => item.id === replacement.attendance.id,
          ),
        ).toMatchObject({
          outcome: "cancelled",
        });
        const released = workspace.replacementCredits.find(
          (item) => item.id === credit.id,
        );
        expect(released?.status).toBe("available");
        expect(released?.usedSessionId).toBeUndefined();
        expect(
          (await repository.listGroupSessions(clinicId, from, until))
            .filter((session) => session.groupId === group.id)
            .map((session) => session.id),
        ).toEqual([firstSession!.id]);
        await expect(enroll(waiting.id)).rejects.toMatchObject({
          code: "GROUP_OR_PATIENT_NOT_FOUND",
        });
      });
    },
  );
}
