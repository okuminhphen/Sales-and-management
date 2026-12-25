export type TransferReceiptStatus =
  | "pending"
  | "approved"
  | "in_transit"
  | "rejected"
  | "completed"
  | "cancelled";

export interface TransferReceiptDto {
  id: string;
  code?: string | null;
  fromBranchId?: string | null;
  toBranchId?: string | null;
  status: TransferReceiptStatus;
  items?: unknown[];
  histories?: unknown[];
  createdBy?: string;
  approvedBy?: string | null;
  stockRequestId?: string | null;
  approvedAt?: string | null;
  dispatchedAt?: string | null;
  completedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export type StockRequestStatus = "pending" | "approved" | "rejected" | "cancelled" | "fulfilled";

export interface StockRequestItemInput {
  productVariantId: string;
  quantity: number;
  note?: string | null;
}

export interface StockRequestDto {
  id: string;
  code: string;
  fromBranchId: string;
  toBranchId: string;
  status: StockRequestStatus;
  createdBy: string;
  approvedBy?: string | null;
  items?: unknown[];
  histories?: unknown[];
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateStockRequestInput {
  fromBranchId: string;
  toBranchId: string;
  items: StockRequestItemInput[];
}

export interface UpdateStockRequestInput {
  toBranchId: string;
  items: StockRequestItemInput[];
}
