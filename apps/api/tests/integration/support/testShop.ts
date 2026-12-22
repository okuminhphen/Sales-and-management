import { randomUUID } from "node:crypto";
import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../src/database/v2/persistence.js";
import type { V2AccessContext } from "../../../src/modules/identity-access/application/access-context.js";
import { SequelizeV2AccessContextRepository } from "../../../src/modules/identity-access/persistence/v2-access-context.repository.js";
import { StudioRepository } from "../../../src/modules/stores/persistence/studio.repository.js";

/** Opens a new shop through the real studio command and returns its owner's access context. */
export const openTestShop = async (persistence: V2Persistence): Promise<V2AccessContext> => {
    const [account] = await persistence.sequelize.query<{ id: string }>(
        `INSERT INTO accounts (email, status, email_verified_at, created_at, updated_at)
         VALUES (?, 'active', statement_timestamp(), statement_timestamp(), statement_timestamp()) RETURNING id`,
        { replacements: [`${randomUUID()}@example.test`], type: QueryTypes.SELECT });
    const { storeId } = await new StudioRepository(persistence).create(account!.id, randomUUID(),
        { name: "Nếp", slug: `shop-${randomUUID().slice(0, 13)}`, industryCode: "furniture" });
    const owner = await new SequelizeV2AccessContextRepository(persistence).findActiveByAccountId(account!.id, storeId);
    if (!owner) throw new Error("The test shop has no usable owner.");
    return owner;
};
