import type { QueryInterface } from "sequelize";

export default {
    async up(query: QueryInterface): Promise<void> {
        await query.sequelize.query(`
            ALTER TABLE conversations ADD COLUMN staff_handled_seq bigint NOT NULL DEFAULT 0,
                ADD CONSTRAINT chk_conversation_staff_handled CHECK (staff_handled_seq BETWEEN 0 AND last_message_seq);
            CREATE INDEX idx_conversations_shop_inbox ON conversations (store_id, last_message_at, id)
                WHERE last_message_seq > 0;
        `);
    },
    async down(query: QueryInterface): Promise<void> {
        await query.sequelize.query(`
            DROP INDEX idx_conversations_shop_inbox;
            ALTER TABLE conversations DROP COLUMN staff_handled_seq;
        `);
    },
};
