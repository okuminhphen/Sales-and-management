import { col, fn, where } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { serializeEntityId } from "../../../shared/contracts/database-scalars.js";
import type {
    BackofficeAuthV2Repository,
    BackofficeCredential,
} from "../application/backoffice-auth-v2.service.js";
import type { AccountAttributes } from "./identity-access.models.js";
import { getIdentityAccessModel, type IdentityAccessModel } from "./identity-access.model-types.js";

/** Sequelize adapter for backoffice credentials. Authorization is read separately. */
export class SequelizeBackofficeAuthV2Repository implements BackofficeAuthV2Repository {
    private readonly account: IdentityAccessModel<AccountAttributes>;

    constructor(private readonly persistence: V2Persistence) {
        this.account = getIdentityAccessModel<AccountAttributes>(persistence, "Account");
    }

    async findCredentialByUsername(username: string): Promise<BackofficeCredential | null> {
        if (!username) return null;
        // The bootstrap SUPER_ADMIN is seeded with email and no username.
        // Accept an email identifier without ever resolving authorization by email.
        const account = await this.account.findOne({
            // Usernames are unique case-insensitively (uq_accounts_username on lower(username)).
            where: username.includes("@")
                ? { email: username.trim().toLowerCase() }
                : where(fn("lower", col("username")), username.toLowerCase()),
        });
        if (!account) return null;

        return {
            accountId: serializeEntityId(account.dataValues.id),
            passwordHash: account.dataValues.passwordHash,
            accountStatus: account.dataValues.status,
        };
    }

    async recordSuccessfulLogin(accountId: string): Promise<void> {
        const now = new Date();
        await this.account.update({ lastLoginAt: now, updatedAt: now }, { where: { id: accountId } });
    }
}
