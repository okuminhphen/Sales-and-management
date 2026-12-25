import type { V2EntityId, V2OffsetPagination } from "./database-v2";

/** Read-only organization directory record returned by Branch V2. */
export interface V2Branch {
  id: V2EntityId;
  code: string;
  name: string;
  address: string;
  phone: string | null;
  email: string | null;
  type: "central" | "branch";
  /** Customers can choose this place to collect an order. */
  pickupEnabled: boolean;
  managerEmployeeId: V2EntityId | null;
}

export interface V2BranchPage {
  branches: readonly V2Branch[];
  pagination: V2OffsetPagination;
}

/** Minimal public directory record used exclusively to select store pickup. */
export interface V2PickupBranch {
  id: V2EntityId;
  name: string;
  address: string;
  type: "central" | "branch";
}

export interface V2PickupBranchPage {
  branches: readonly V2PickupBranch[];
  pagination: V2OffsetPagination;
}
