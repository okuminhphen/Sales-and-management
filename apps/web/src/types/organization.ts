export interface BranchDto {
  id: string;
  code: string;
  name: string;
  address: string;
  phone: string | null;
  email: string | null;
  type: "central" | "branch";
  managerEmployeeId: string | null;
}

/** Public, allowlisted branch details for customer store-pickup selection. */
export type PickupBranchDto = Pick<BranchDto, "id" | "name" | "address" | "type">;

export interface BranchUpdateInput {
  name: string;
  address: string;
  phone: string | null;
  email: string | null;
  type: "central" | "branch";
}

export interface BranchCreateInput extends BranchUpdateInput {
  code: string;
}

export type BranchInput = BranchCreateInput | BranchUpdateInput;

export interface EmployeeDto {
  id: string;
  accountId: string | null;
  branchId: string;
  code: string;
  fullName: string;
  position: string | null;
  phone: string | null;
  email: string | null;
  salary: string | null;
  status: "active" | "inactive";
  hiredAt: string | null;
}

export type CreateEmployeeInput = Omit<EmployeeDto, "id" | "status" | "salary" | "hiredAt"> & Partial<Pick<EmployeeDto, "salary" | "hiredAt">>;
export type UpdateEmployeeInput = Partial<Pick<
  EmployeeDto,
  "fullName" | "position" | "phone" | "email" | "salary" | "hiredAt"
>>;
