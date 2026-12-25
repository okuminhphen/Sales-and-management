import { z } from "zod";

/** Words a person typed, always shown as text: no markup and no control characters. */
export const plainText = (min: number, max: number) =>
    z.string().trim().min(min).max(max).regex(/^[^<>\p{Cc}]+$/u);

/** Same rule for a paragraph, where a line break is part of the text. */
export const plainParagraph = (min: number, max: number) =>
    z.string().trim().min(min).max(max).regex(/^(?:[^<>\p{Cc}]|\n)+$/u);
