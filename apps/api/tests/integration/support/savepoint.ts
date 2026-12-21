import type { Sequelize, Transaction } from "sequelize";
import { expect } from "vitest";

let savepointCounter = 0;

/**
 * PostgreSQL aborts the whole transaction after a failed statement. Constraint
 * tests that expect several rejections inside one fixture transaction therefore
 * run each attempt in its own savepoint and roll back to it afterwards.
 */
export const expectRejectsInSavepoint = async (
    transaction: Transaction,
    work: () => Promise<unknown>,
    expected?: string | RegExp,
): Promise<void> => {
    const sequelize = (transaction as unknown as { sequelize: Sequelize }).sequelize;
    const name = `expect_reject_${++savepointCounter}`;
    await sequelize.query(`SAVEPOINT ${name}`, { transaction });
    try {
        if (expected === undefined) await expect(work()).rejects.toThrow();
        else await expect(work()).rejects.toThrow(expected);
    } finally {
        await sequelize.query(`ROLLBACK TO SAVEPOINT ${name}`, { transaction });
    }
};
