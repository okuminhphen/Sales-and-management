import { Sequelize } from "sequelize";
import { databaseEnv, type DatabaseEnv } from "../../config/database-env.js";

/** SQL statement_timestamp() and ORM Date writes share the UTC session clock. */
export const createV2Sequelize = (database = databaseEnv.DATABASE_NAME, settings: DatabaseEnv = databaseEnv): Sequelize => new Sequelize({
    database,
    username: settings.DATABASE_USER,
    password: settings.DATABASE_PASSWORD,
    host: settings.DATABASE_HOST,
    port: settings.DATABASE_PORT,
    dialect: "postgres",
    // Bounded lock waits (like innodb_lock_wait_timeout before): 55P03 is retried by
    // retryV2Transaction. Idle transactions cannot pin row locks indefinitely.
    dialectOptions: { lock_timeout: 10_000, idle_in_transaction_session_timeout: 60_000 },
    timezone: "+00:00",
    logging: false,
    pool: { max: 10, min: 0, acquire: 30_000, idle: 10_000 },
});
