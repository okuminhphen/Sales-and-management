import { adminApi as axios, customerApi } from "../middlewares/axiosConfig";
import { loadAllPages } from "./pagination";
import type { ApiEnvelope, EntityId } from "../types/http";
import type { BranchCreateInput, BranchDto, BranchInput, BranchUpdateInput, PickupBranchDto } from "../types/organization";
import { parseV2BranchDetailResponse, parseV2BranchListResponse, parseV2PickupBranchListResponse } from "./branch-v2.contract";
import { parseV2EntityId } from "./database-v2.contract";

type LegacyBranchType = BranchDto["type"] | "BRANCH" | "CENTRAL";

const normalizeBranchInput = <T extends BranchInput>(branchData: T): T => ({
  ...branchData,
  phone: branchData.phone?.trim() || null,
  email: branchData.email?.trim() || null,
  type: (String(branchData.type).toLowerCase() === "central" ? "central" : "branch") as LegacyBranchType,
} as T);

const parseBranchMutationResponse = (value: unknown): BranchDto => {
  const branch = parseV2BranchDetailResponse(value);
  if (!branch) throw new TypeError("Invalid branch response");
  return branch;
};

const getAllBranches = async () => {
  return loadAllPages(async (pageNumber, limit) => {
  const response = await axios.get<ApiEnvelope<unknown>>("/branch/read", { params: { page: pageNumber, limit } });
  const page = parseV2BranchListResponse(response.data);
  if (!page) throw new TypeError("Invalid branch list response");
  return { ...response, data: { ...response.data, DT: [...page.branches] } };
  });
};

const getPickupBranches = async (): Promise<PickupBranchDto[]> => {
  const result = await loadAllPages(async (pageNumber, limit) => {
  const response = await customerApi.get<ApiEnvelope<unknown>>("/branch/pickup/read", { params: { page: pageNumber, limit } });
  const page = parseV2PickupBranchListResponse(response.data);
  if (!page) throw new TypeError("Invalid pickup branch list response");
  return { ...response, data: { ...response.data, DT: [...page.branches] } };
  });
  return result.data.DT;
};

const createBranch = (branchData: BranchCreateInput) => {
  return axios.post<ApiEnvelope<unknown>>("/branch/create", normalizeBranchInput(branchData))
    .then((response) => ({ ...response, data: { ...response.data, DT: parseBranchMutationResponse(response.data) } }));
};

const updateBranch = (branchId: EntityId, branchData: BranchUpdateInput) => {
  return axios.put<ApiEnvelope<unknown>>(`/branch/update/${branchId}`, normalizeBranchInput(branchData))
    .then((response) => ({ ...response, data: { ...response.data, DT: parseBranchMutationResponse(response.data) } }));
};

const getBranchById = (branchId: EntityId) => {
  return axios.get<ApiEnvelope<unknown>>(`/branch/${branchId}`).then((response) => ({
    ...response,
    data: { ...response.data, DT: parseBranchMutationResponse(response.data) },
  }));
};

export {
  getAllBranches,
  getPickupBranches,
  createBranch,
  updateBranch,
  getBranchById,
};

export const assignBranchManager = (branchId: EntityId, employeeId: string | null) => {
  const id = parseV2EntityId(branchId);
  const managerId = employeeId === null ? null : parseV2EntityId(employeeId);
  if (!id || (employeeId !== null && !managerId)) throw new TypeError("Invalid branch manager assignment ID");
  return axios.put<ApiEnvelope<unknown>>(`/branch/${id}/manager`, { employeeId: managerId })
    .then(response => ({ ...response, data: { ...response.data, DT: parseBranchMutationResponse(response.data) } }));
};
