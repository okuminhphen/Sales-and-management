import type { V2CatalogImage } from "../types/catalog-v2";

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const parseText = (value: unknown, maximum: number): string | null =>
  typeof value === "string" && value.trim().length > 0 && value.length <= maximum ? value : null;

/** Validates one public image returned by a V2 catalog-backed read model. */
export const parseV2CatalogImage = (value: unknown): V2CatalogImage | null => {
  if (!isRecord(value)) return null;
  const url = parseText(value.url, 2_000);
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? { url } : null;
  } catch {
    return null;
  }
};
