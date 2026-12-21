'use strict';

const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');
const { Client } = require('pg');

function loadDatabaseConfig(inherited = process.env, source) {
  const file = source ?? fs.readFileSync(path.resolve(__dirname, '../../.env'), 'utf8');
  const env = { ...dotenv.parse(file), ...inherited };
  const port = Number(env.DATABASE_PORT || 5432);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('DATABASE_PORT must be a valid TCP port.');
  return {
    host: env.DATABASE_HOST || 'localhost', port,
    database: env.DATABASE_NAME || 'sale_and_managements_db',
    user: env.DATABASE_USER || 'postgres', password: env.DATABASE_PASSWORD || '',
  };
}

async function connectPostgres(config) {
  const client = new Client({ ...config, connectionTimeoutMillis: 5000 });
  await client.connect();
  return client;
}

async function checkDatabaseConnection(config, connect = connectPostgres) {
  let connection;
  try {
    connection = await connect(config);
    const { rows } = await connection.query('SELECT current_database() AS database, current_setting(\'server_version\') AS version');
    if (rows[0]?.database !== config.database) throw new Error('Unexpected database.');
    return { host: config.host, port: config.port, database: config.database, version: rows[0].version };
  } catch (error) {
    const code = typeof error.code === 'string' && /^[A-Z0-9_]+$/.test(error.code) ? error.code : 'CONNECTION_FAILED';
    throw new Error(`Database connection failed (${code}) at ${config.host}:${config.port}/${config.database}. Check DATABASE_HOST/DATABASE_PORT against the Docker published host port; containers use postgres:5432.`);
  } finally {
    if (connection) await connection.end();
  }
}

if (require.main === module) {
  Promise.resolve().then(() => checkDatabaseConnection(loadDatabaseConfig()))
    .then((result) => console.log(`Database preflight PASS: ${result.host}:${result.port}/${result.database} (PostgreSQL ${result.version})`))
    .catch((error) => { console.error(error.message); process.exitCode = 1; });
}

module.exports = { loadDatabaseConfig, checkDatabaseConnection };
