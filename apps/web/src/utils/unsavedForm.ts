import { shopKey } from "../config/shop";

/**
 * What a person typed and has not saved, kept in this browser tab so that another screen, a reload or the end
 * of the session does not lose it. The key holds the account, so the next person on this computer never sees it.
 */
export const unsavedForm = <T>(name: string, accountId: string | undefined, isValid: (value: Partial<T>) => boolean) => {
  const key = shopKey(`unsaved:${accountId}:${name}`);
  return {
    read(): T | null {
      if (!accountId) return null;
      try {
        const value = JSON.parse(sessionStorage.getItem(key) ?? "null") as Partial<T> | null;
        return value && isValid(value) ? value as T : null;
      } catch { return null; }
    },
    save(value: T): void {
      if (!accountId) return;
      // A browser that refuses storage only loses the comfort of finding the text again.
      try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* Keep working without a copy */ }
    },
    clear(): void { sessionStorage.removeItem(key); },
  };
};
