import { afterAll, beforeAll, describe, it } from "vitest";
import { MysqlClinicRepository } from "../../../mysql-repository.js";
import { verifyCampaignEventRepository } from "../../../test-support/campaign-events-suite.js";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../test-support/mysql-database.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)(
  "MySQL participantes de eventos nas campanhas",
  () => {
    let database: TestDatabase | undefined;
    beforeAll(async () => {
      database = await createTestDatabase("campaignevents");
    }, 60_000);
    afterAll(async () => {
      await database?.drop();
    });
    it("guarda o filtro de eventos e liga o lead ao evento", async () => {
      await verifyCampaignEventRepository(
        new MysqlClinicRepository(database!.pool),
      );
    });
  },
);
