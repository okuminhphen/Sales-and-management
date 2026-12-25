import { randomInt } from "node:crypto";

/** Characters nobody mixes up when they read a code out. */
const CHARACTERS = "23456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Not a number that counts up, because that would tell everybody how much a shop sells. */
export const newOrderCode = (): string => Array.from({ length: 8 }, () => CHARACTERS[randomInt(CHARACTERS.length)]).join("");
