import { violatedUniqueConstraint } from "../../../database/v2/unique-violation.js";
import {
    Op,
    QueryTypes,
    UniqueConstraintError,
} from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import { retryV2Transaction } from "../../../database/v2/transaction-retry.js";
import { serializeEntityId } from "../../../shared/contracts/database-scalars.js";
import type {
    AccountAttributes,
    AccountRoleAttributes,
    CustomerAttributes,
    RoleAttributes,
} from "./identity-access.models.js";
import type {
    CustomerAuthV2Repository,
    CustomerCredential,
    CustomerProfile,
    RegisterVerifiedCustomerInput,
} from "../application/customer-auth-v2.service.js";
import {
    getIdentityAccessModel,
    type IdentityAccessModel,
} from "./identity-access.model-types.js";

const customerRoleCode = "CUSTOMER" as const;

const isEmailUniqueConstraint = (error: UniqueConstraintError): boolean =>
    violatedUniqueConstraint(error) === "uq_accounts_email";
const isUsernameUniqueConstraint = (error: UniqueConstraintError): boolean =>
    violatedUniqueConstraint(error) === "uq_accounts_username";

/**
 * PostgreSQL adapter for the V2 customer credential flow. All Account, Customer and
 * AccountRole writes run in exactly one transaction; no legacy model is imported.
 */
export class SequelizeCustomerAuthV2Repository implements CustomerAuthV2Repository {
    private readonly account: IdentityAccessModel<AccountAttributes>;
    private readonly accountRole: IdentityAccessModel<AccountRoleAttributes>;
    private readonly customer: IdentityAccessModel<CustomerAttributes>;
    private readonly role: IdentityAccessModel<RoleAttributes>;

    constructor(private readonly persistence: V2Persistence) {
        this.account = getIdentityAccessModel<AccountAttributes>(persistence, "Account");
        this.accountRole = getIdentityAccessModel<AccountRoleAttributes>(persistence, "AccountRole");
        this.customer = getIdentityAccessModel<CustomerAttributes>(persistence, "Customer");
        this.role = getIdentityAccessModel<RoleAttributes>(persistence, "Role");
    }

    async registerVerifiedCustomer(scope: StoreScope, input: RegisterVerifiedCustomerInput): Promise<
        | { kind: "created"; accountId: string; customerId: string }
        | { kind: "email_already_exists" }
        | { kind: "username_already_exists" }
    > {
        try {
            return await retryV2Transaction(() => this.persistence.inTransaction(async (transaction) => {
                const existingAccount = await this.account.findOne({
                    where: { email: input.email },
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                });
                if (existingAccount) return { kind: "email_already_exists" } as const;

                const customerRole = await this.role.findOne({
                    where: { code: customerRoleCode },
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                });
                if (!customerRole) {
                    throw new Error("Database V2 is missing the required CUSTOMER role.");
                }

                const now = new Date();
                await this.account.create({
                    email: input.email,
                    username: input.username,
                    passwordHash: input.passwordHash,
                    status: "active",
                    emailVerifiedAt: now,
                    lastLoginAt: null,
                    createdAt: now,
                    updatedAt: now,
                }, { transaction });
                // Re-read the account through the
                // BIGINT-string connection boundary rather than trusting the create() result id.
                const persistedAccount = await this.account.findOne({
                    where: { email: input.email },
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                });
                if (!persistedAccount) {
                    throw new Error("Database V2 did not persist the newly created account.");
                }
                const accountId = serializeEntityId(persistedAccount.dataValues.id);
                await this.customer.create({
                    storeId: scope.storeId,
                    accountId,
                    fullName: input.username,
                    phone: input.phone,
                    status: "active",
                    loyaltyPoints: 0,
                    createdAt: now,
                    updatedAt: now,
                }, { transaction });
                const persistedCustomer = await this.customer.findOne({
                    where: { storeId: scope.storeId, accountId },
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                });
                if (!persistedCustomer) {
                    throw new Error("Database V2 did not persist the newly created customer.");
                }
                const customerId = serializeEntityId(persistedCustomer.dataValues.id);

                await this.accountRole.create({
                    accountId,
                    roleId: customerRole.dataValues.id,
                    scopeType: "global",
                    scopeKey: "GLOBAL",
                    branchId: null,
                    assignedByAccountId: null,
                    assignedAt: now,
                }, { transaction });

                return { kind: "created", accountId, customerId } as const;
            }));
        } catch (error) {
            if (error instanceof UniqueConstraintError && isEmailUniqueConstraint(error)) {
                return { kind: "email_already_exists" };
            }
            if (error instanceof UniqueConstraintError && isUsernameUniqueConstraint(error)) {
                return { kind: "username_already_exists" };
            }
            throw error;
        }
    }

    async findCredentialByEmailOrPhone(scope: StoreScope, identifier: string): Promise<CustomerCredential | null> {
        const [found, customerRole] = await Promise.all([
            identifier.includes("@") ? this.findByEmail(scope, identifier) : this.findByPhone(scope, identifier),
            this.role.findOne({ where: { code: customerRoleCode } }),
        ]);
        if (!found || !customerRole) return null;
        const { account, customer } = found;
        const accountId = serializeEntityId(account.dataValues.id);

        const assignment = await this.accountRole.findOne({
            where: {
                accountId,
                roleId: customerRole.dataValues.id,
                scopeType: "global",
                scopeKey: "GLOBAL",
            },
        });
        if (!assignment) return null;

        return {
            accountId,
            email: account.dataValues.email,
            passwordHash: account.dataValues.passwordHash,
            accountStatus: account.dataValues.status,
            profile: customer && {
                customerId: serializeEntityId(customer.dataValues.id), customerStatus: customer.dataValues.status,
            },
            role: { code: customerRoleCode, name: customerRole.dataValues.name },
        };
    }

    async openProfile({ storeId }: StoreScope, accountId: string): Promise<CustomerProfile> {
        // Two first sign-ins may arrive together. The unique key keeps one profile and never touches an existing one.
        await this.persistence.sequelize.query(
            `INSERT INTO customers (store_id, account_id, full_name, status, loyalty_points, created_at, updated_at)
             SELECT ?, id, username, 'active', 0, statement_timestamp(), statement_timestamp() FROM accounts WHERE id = ?
             ON CONFLICT (account_id, store_id) DO NOTHING`,
            { replacements: [storeId, accountId], type: QueryTypes.INSERT },
        );
        const profile = await this.customer.findOne({ where: { accountId, storeId } });
        if (!profile) throw new Error("Database V2 did not persist the customer profile.");
        return { customerId: serializeEntityId(profile.dataValues.id), customerStatus: profile.dataValues.status };
    }

    async recordSuccessfulLogin(accountId: string): Promise<void> {
        const now = new Date();
        await this.account.update(
            { lastLoginAt: now, updatedAt: now },
            { where: { id: accountId } },
        );
    }

    /** An email belongs to the account, so it is found in every shop. */
    private async findByEmail({ storeId }: StoreScope, email: string) {
        const account = await this.account.findOne({ where: { email } });
        if (!account) return null;
        const customer = await this.customer.findOne({ where: { accountId: serializeEntityId(account.dataValues.id), storeId } });
        return { account, customer };
    }

    /** A phone number belongs to the profile, so it is found only in its own shop. */
    private async findByPhone({ storeId }: StoreScope, phone: string) {
        const customers = await this.customer.findAll({
            where: {
                phone,
                storeId,
                accountId: { [Op.not]: null },
            },
            limit: 2,
        });
        const [customer] = customers;
        if (!customer || customers.length > 1) return null;
        const account = await this.account.findByPk(serializeEntityId(customer.dataValues.accountId!));
        return account && { account, customer };
    }
}
