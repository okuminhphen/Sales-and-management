import { QueryTypes, type Sequelize } from "sequelize";
import { LEGACY_STORE_SLUG } from "../../modules/stores/persistence/legacy-store.js";
import type { Run, Session, Shop } from "./pilot-report.js";

type Filter = { from?: string; to?: string; exclude: string[] };

// Choose the shops once by creation day. Later outcomes still belong to the same pilot.
const cohort = `/* every shop: compare pilot cohorts without returning shop identities */
    WITH RECURSIVE cohort AS (
        SELECT s.id, s.created_at, p.code AS solution FROM stores s
        JOIN industry_profiles p ON p.id = s.industry_profile_id
        WHERE s.slug NOT IN (:exclude)
          AND (:from IS NULL OR s.created_at >= :from::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
          AND (:to IS NULL OR s.created_at < (:to::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
    ) `;

export const readPilot = (db: Sequelize, { from, to, exclude }: Filter) => db.transaction(async transaction => {
    await db.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY", { transaction });
    const [clock] = await db.query<{ now: Date }>("SELECT CURRENT_TIMESTAMP AS now", { type: QueryTypes.SELECT, transaction });
    const read = <T extends object>(sql: string) => db.query<T>(cohort + sql, {
        type: QueryTypes.SELECT, transaction, replacements: { from: from ?? null, to: to ?? null, exclude: [LEGACY_STORE_SLUG, ...exclude] },
    });

    const shops = await read<Shop>(`SELECT s.solution, s.created_at AS created, d.source, d.created_at AS draft, p.published,
            v.visits, v.checkouts,
            (SELECT count(*)::float8 FROM orders o WHERE o.store_id = s.id AND o.channel = 'online'
                AND o.created_at >= v.first::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
                AND o.created_at <= CURRENT_TIMESTAMP) AS "onlineOrders",
            (SELECT min(o.fulfilled_at) FROM orders o WHERE o.store_id = s.id AND o.status = 'completed'
                AND o.fulfilled_at >= p.published) AS completed
        FROM cohort s
        CROSS JOIN LATERAL (
            SELECT min(day) AS first,
                sum(CASE WHEN step = 'visit' THEN hits ELSE 0 END)::float8 AS visits,
                sum(CASE WHEN step = 'checkout' THEN hits ELSE 0 END)::float8 AS checkouts
            FROM shop_visits WHERE store_id = s.id AND day <= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
        ) v
        LEFT JOIN LATERAL (
            SELECT source, created_at FROM storefront_revisions WHERE store_id = s.id AND source IN ('manual','agent')
            ORDER BY created_at, id LIMIT 1
        ) d ON true
        CROSS JOIN LATERAL (
            SELECT min(created_at) AS published FROM store_commands WHERE store_id = s.id AND action = 'publish'
        ) p`);

    // Match the saved JSONB once per session. Only the original option carries the recommendation.
    const sessions = await read<Session>(`, received AS (
            SELECT s.solution, d.store_id, d.id AS session_id, a.created_at AS applied_at,
                CASE WHEN count(*) FILTER (WHERE c.config = a.config) = 1
                    THEN min(c.id) FILTER (WHERE c.config = a.config) END AS chosen
            FROM cohort s JOIN design_sessions d ON d.store_id = s.id
            JOIN design_candidates c ON c.store_id = d.store_id AND c.session_id = d.id
            LEFT JOIN storefront_revisions a ON a.store_id = d.store_id AND a.id = d.applied_revision_id
            WHERE d.expires_at > CURRENT_TIMESTAMP
            GROUP BY s.solution, d.store_id, d.id, a.created_at
        ), ancestors AS (
            SELECT c.store_id, c.session_id, c.id, c.parent_candidate_id, c.recommended
            FROM received d JOIN design_candidates c
                ON c.store_id = d.store_id AND c.session_id = d.session_id AND c.id = d.chosen
            UNION
            SELECT p.store_id, p.session_id, p.id, p.parent_candidate_id, p.recommended
            FROM ancestors c JOIN design_candidates p
                ON p.store_id = c.store_id AND p.session_id = c.session_id AND p.id = c.parent_candidate_id
        )
        SELECT d.solution, d.applied_at IS NOT NULL AS applied,
            (SELECT count(*)::int FROM design_runs r WHERE r.store_id = d.store_id AND r.session_id = d.session_id
                AND r.kind = 'refine' AND r.created_at <= d.applied_at) AS edits, root.recommended
        FROM received d LEFT JOIN ancestors root
            ON root.store_id = d.store_id AND root.session_id = d.session_id AND root.parent_candidate_id IS NULL`);

    // Discard clears question text. A successful run produces either candidates or a question, in one transaction.
    const runs = await read<Run>(`SELECT s.solution, r.kind, r.status, r.error_code AS error,
            r.status = 'succeeded' AND NOT EXISTS (SELECT 1 FROM design_candidates c
                WHERE c.store_id = r.store_id AND c.session_id = r.session_id AND c.run_id = r.id) AS asked,
            (extract(epoch FROM r.finished_at - r.created_at) * 1000)::float8 AS duration,
            r.input_tokens AS input, r.output_tokens AS output
        FROM cohort s JOIN design_runs r ON r.store_id = s.id
        JOIN design_sessions d ON d.store_id = r.store_id AND d.id = r.session_id
        WHERE d.expires_at > CURRENT_TIMESTAMP`);
    return { asOf: clock!.now, from, to, shops, sessions, runs };
});
