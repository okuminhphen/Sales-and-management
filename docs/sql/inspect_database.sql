-- Structure and size of a PostgreSQL database. Read-only, no customer data in the output.
-- psql -d <database> -f docs/sql/inspect_database.sql
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY;

SELECT current_database() AS database, current_setting('server_version') AS server, pg_size_pretty(pg_database_size(current_database())) AS size,
       statement_timestamp() AS measured_at;

SELECT name, executed_at, checksum FROM database_v2_migrations ORDER BY name;

-- Rows are the estimate of the last ANALYZE.
SELECT relname AS table_name, reltuples::bigint AS estimated_rows, pg_size_pretty(pg_total_relation_size(oid)) AS size_with_indexes
FROM pg_class WHERE relkind = 'r' AND relnamespace = current_schema()::regnamespace
ORDER BY pg_total_relation_size(oid) DESC, relname;

-- Both lists must be empty before a release.
SELECT conrelid::regclass AS table_name, conname AS unchecked_constraint
FROM pg_constraint WHERE NOT convalidated AND connamespace = current_schema()::regnamespace;
SELECT indrelid::regclass AS table_name, indexrelid::regclass AS broken_index
FROM pg_index JOIN pg_class ON pg_class.oid = indexrelid
WHERE NOT indisvalid AND relnamespace = current_schema()::regnamespace;

COMMIT;
