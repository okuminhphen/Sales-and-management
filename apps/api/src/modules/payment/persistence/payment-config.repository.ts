import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import type { SecretBox } from "../../../security/secret-box.js";
import { serializeDatabaseEntityId, type EntityId } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import type { ActiveConfig, Merchant, PaymentConfigRepository } from "../application/payment-config.service.js";
import type { MerchantReader, StoredMerchant } from "../application/shop-gateways.js";

type MaybeConfigRow = { [Field in keyof ConfigRow]: ConfigRow[Field] | null };
type ConfigRow = { storeId: string; id: string; tmnCode: string; sealed: string };
const columns = `c.store_id AS "storeId", c.id, c.tmn_code AS "tmnCode", c.secret_ciphertext AS sealed`;
/** The secret opens only for this shop and this merchant code. */
const placeOf = (storeId: string, tmnCode: string): string => `vnpay:${storeId}:${tmnCode}`;

/** Old rows stay, because VNPay may still report a payment that was signed with one of them. */
export class SequelizePaymentConfigRepository implements PaymentConfigRepository, MerchantReader {
    constructor(private readonly persistence: V2Persistence, private readonly box: SecretBox | null) {}

    async find({ storeId }: StoreScope): Promise<ActiveConfig | null> {
        const [row] = await this.select<{ tmnCode: string; verifiedAt: Date | string }>(
            `SELECT tmn_code AS "tmnCode", verified_at AS "verifiedAt" FROM store_payment_configs WHERE store_id = ? AND is_active`, [storeId]);
        return row ? { tmnCode: row.tmnCode, verifiedAt: new Date(row.verifiedAt) } : null;
    }

    async replace({ storeId }: StoreScope, { tmnCode, hashSecret, actorAccountId }: Merchant & { actorAccountId: EntityId }): Promise<ActiveConfig> {
        if (!this.box) throw new Error("This server has no key for secrets.");
        const sealed = this.box.seal(hashSecret, placeOf(storeId, tmnCode));
        return this.persistence.inTransaction(async (transaction) => {
            const sql = this.persistence.sequelize;
            // Two people saving at once take turns, also when the shop has no account yet.
            await sql.query("SELECT id FROM stores WHERE id = ? FOR NO KEY UPDATE", { replacements: [storeId], transaction });
            await sql.query(`UPDATE store_payment_configs SET is_active = FALSE, retired_at = statement_timestamp(), updated_at = statement_timestamp()
                WHERE store_id = ? AND is_active`, { replacements: [storeId], transaction });
            const [row] = await sql.query<{ verifiedAt: Date | string }>(
                `INSERT INTO store_payment_configs (store_id, tmn_code, secret_ciphertext, is_active, created_by_account_id, verified_at, created_at, updated_at)
                 VALUES (?, ?, ?, TRUE, ?, statement_timestamp(), statement_timestamp(), statement_timestamp()) RETURNING verified_at AS "verifiedAt"`,
                { replacements: [storeId, tmnCode, sealed, actorAccountId], transaction, type: QueryTypes.SELECT });
            return { tmnCode, verifiedAt: new Date(row!.verifiedAt) };
        });
    }

    async retire({ storeId }: StoreScope): Promise<void> {
        await this.persistence.sequelize.query(`UPDATE store_payment_configs SET is_active = FALSE, retired_at = statement_timestamp(),
            updated_at = statement_timestamp() WHERE store_id = ? AND is_active`, { replacements: [storeId] });
    }

    async active({ storeId }: StoreScope): Promise<StoredMerchant | null> {
        return this.first(await this.select<ConfigRow>(`SELECT ${columns} FROM store_payment_configs c WHERE c.store_id = ? AND c.is_active`, [storeId]));
    }

    async byId({ storeId }: StoreScope, configId: EntityId): Promise<StoredMerchant | null> {
        return this.first(await this.select<ConfigRow>(`SELECT ${columns} FROM store_payment_configs c WHERE c.store_id = ? AND c.id = ?`, [storeId, configId]));
    }

    async ofPayment(paymentId: string): Promise<{ merchant: StoredMerchant | null } | null> {
        const [row] = await this.select<MaybeConfigRow>(
            `/* every shop: VNPay names only the payment, whose shop decides the secret */ SELECT ${columns} FROM payments p
             LEFT JOIN store_payment_configs c ON c.store_id = p.store_id AND c.id = p.payment_config_id WHERE p.id = ? AND p.provider = 'vnpay'`, [paymentId]);
        return row ? { merchant: row.id === null ? null : this.stored(row as ConfigRow) } : null;
    }

    async byCode(tmnCode: string): Promise<StoredMerchant[]> {
        const rows = await this.select<ConfigRow>(`/* every shop: answers VNPay about a payment no shop has */ SELECT ${columns}
            FROM store_payment_configs c WHERE c.tmn_code = ? ORDER BY c.id DESC LIMIT 10`, [tmnCode]);
        return rows.map((row) => this.stored(row));
    }

    private select<T extends object>(sql: string, replacements: unknown[]): Promise<T[]> {
        return this.persistence.sequelize.query<T>(sql, { replacements, type: QueryTypes.SELECT });
    }

    private first = ([row]: ConfigRow[]): StoredMerchant | null => row ? this.stored(row) : null;

    private stored({ storeId, id, tmnCode, sealed }: ConfigRow): StoredMerchant {
        return { configId: serializeDatabaseEntityId(id), open: () => {
            if (!this.box) throw new Error("This server has no key for secrets.");
            return { tmnCode, hashSecret: this.box.open(sealed, placeOf(storeId, tmnCode)) };
        } };
    }
}
