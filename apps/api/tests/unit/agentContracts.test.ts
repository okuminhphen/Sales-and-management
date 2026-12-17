import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ZodType } from "zod";
import {
    agentContractSchemas,
    chatbotMessageBody,
} from "../../src/modules/chatbot/chatbot.dto.js";

type Example = { contract: string; payload: Record<string, unknown> };
type InvalidCase = {
    name: string; base: string; patch?: Record<string, unknown>; remove?: string[];
};
const fixture = JSON.parse(readFileSync(
    new URL("../../../../contracts/chatbot-agent.v1.json", import.meta.url), "utf8",
)) as { examples: Record<string, Example>; invalid: InvalidCase[] };
const schemas: Record<string, ZodType> = agentContractSchemas;

describe("shared agent contracts", () => {
    for (const [name, example] of Object.entries(fixture.examples)) {
        it(`accepts ${name}`, () => {
            const schema = schemas[example.contract];
            expect(schema.parse(example.payload)).toBeDefined();
        });
    }

    for (const invalid of fixture.invalid) {
        it(`rejects ${invalid.name}`, () => {
            const example = fixture.examples[invalid.base];
            const payload = { ...structuredClone(example.payload), ...invalid.patch };
            for (const key of invalid.remove ?? []) delete payload[key];
            expect(schemas[example.contract].safeParse(payload).success).toBe(false);
        });
    }

    it("counts message codepoints consistently with Python", () => {
        expect(chatbotMessageBody.parse({ message: `  ${"😊".repeat(2000)}  ` }).message)
            .toBe("😊".repeat(2000));
        expect(chatbotMessageBody.safeParse({ message: "😊".repeat(2001) }).success).toBe(false);
    });

});
