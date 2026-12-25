/** What an account has typed to open a shop, kept in this browser tab until the shop exists. */
export type StoreCreateForm = {
  name: string;
  /** Set only when the person edited the address. */
  slug?: string;
  industryCode: string;
  /** The last command sent. It may have worked even if its answer was lost, so the same input keeps the same key. */
  sent?: { payload: string; key: string };
};
const storageKey = (accountId: string) => `store-create:${accountId}`;
const isText = (value: unknown): value is string => typeof value === "string";

export const readStoreCreate = (accountId: string | undefined): StoreCreateForm | null => {
  if (!accountId) return null;
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey(accountId)) || "null") as Partial<StoreCreateForm> | null;
    if (!value || !isText(value.name) || !isText(value.industryCode) || (value.slug !== undefined && !isText(value.slug))
      || (value.sent !== undefined && (!isText(value.sent.payload) || !isText(value.sent.key)))) return null;
    return value as StoreCreateForm;
  } catch { return null; }
};
export const saveStoreCreate = (accountId: string | undefined, form: StoreCreateForm) => {
  if (!accountId) return;
  // A browser that refuses storage only loses the comfort of finding the form again.
  try {
    if (form.name || form.slug || form.industryCode) sessionStorage.setItem(storageKey(accountId), JSON.stringify(form));
    else sessionStorage.removeItem(storageKey(accountId));
  } catch { /* Keep working without a copy */ }
};
export const clearStoreCreate = (accountId: string | undefined) => { if (accountId) sessionStorage.removeItem(storageKey(accountId)); };
