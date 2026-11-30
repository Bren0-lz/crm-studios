import {
  createTestDatabase,
  type TestDatabase,
} from "../../../test-support/mysql-database.js";
import { afterEach, beforeEach, describe, it } from "vitest";
import { MysqlClinicRepository } from "../../../mysql-repository.js";
import {
  historyActionsApp,
  verifyConcurrentUsers,
  verifyCreateThenAct,
  verifyEditAndCompletion,
  verifyEnrollmentCancel,
  verifyRenewalAndCompletion,
  verifySaleAndPartialPayment,
} from "../../../test-support/history-actions-suite.js";

// Histórico agrupado por comando (QM16) no MySQL: `operation_id` das tabelas (migração
// 0074) e dos metadados de `audit_events`. Mesmo roteiro da memória
// (`modules/history/history-actions.integration.test.ts`).
describe.skipIf(!process.env.TEST_DATABASE_URL)(
  "MySQL: histórico agrupado por comando",
  () => {
    // Um banco por cenário: os horários dos atendimentos e turmas se repetem entre eles.
    let database: TestDatabase | undefined;
    const apps: { close(): Promise<unknown> }[] = [];
    beforeEach(async () => {
      database = await createTestDatabase("historyactions");
    }, 60_000);
    afterEach(async () => {
      await Promise.all(apps.splice(0).map((app) => app.close()));
      await database?.drop();
      database = undefined;
    });
    const setup = async () => {
      const h = await historyActionsApp(
        new MysqlClinicRepository(database!.pool),
      );
      apps.push(h.app);
      return h;
    };

    it("never mixes the records of two users with overlapping commands", async () => {
      await verifyConcurrentUsers(await setup());
    });

    it("keeps the automatic plan renewal apart from the appointment completion", async () => {
      await verifyRenewalAndCompletion(await setup());
    });

    it("keeps an edit and a completion of the same appointment apart", async () => {
      await verifyEditAndCompletion(await setup());
    });

    it("does not turn the cancellation of an enrollment into the enrollment", async () => {
      await verifyEnrollmentCancel(await setup());
    });

    it("keeps creating and acting on the same record apart, with one user", async () => {
      await verifyCreateThenAct(await setup(), "same");
    });

    it("keeps creating and acting on the same record apart, with two users", async () => {
      await verifyCreateThenAct(await setup(), "other");
    });

    it("summarizes a plan sale and a partial payment with client, value and object", async () => {
      await verifySaleAndPartialPayment(await setup());
    });
  },
);
