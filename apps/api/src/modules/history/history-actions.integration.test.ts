import { afterEach, describe, it } from "vitest";
import { MemoryClinicRepository } from "../../memory-repository.js";
import {
  historyActionsApp,
  verifyConcurrentUsers,
  verifyCreateThenAct,
  verifyEditAndCompletion,
  verifyEnrollmentCancel,
  verifyRenewalAndCompletion,
  verifySaleAndPartialPayment,
} from "../../test-support/history-actions-suite.js";

// Histórico agrupado por comando (QM16); o mesmo roteiro roda no MySQL
// (`storage/mysql/tests/history-actions.integration.test.ts`).
describe("history grouped by command", () => {
  const apps: { close(): Promise<unknown> }[] = [];
  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });
  const setup = async () => {
    const h = await historyActionsApp(new MemoryClinicRepository());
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
});
