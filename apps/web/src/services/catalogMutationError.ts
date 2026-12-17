/** A safe operator-facing result for multi-step catalogue saves. Never wraps provider error bodies. */
export class CatalogMutationError extends Error {
  constructor(message: string) { super(message); this.name = "CatalogMutationError"; }
}
