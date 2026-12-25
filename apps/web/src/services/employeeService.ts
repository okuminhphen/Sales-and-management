import { adminApi as axios } from "../middlewares/axiosConfig";
import type { ApiEnvelope, EntityId } from "../types/http";
import type { CreateEmployeeInput, EmployeeDto, StaffAccessDto, UpdateEmployeeInput } from "../types/organization";
import { parseV2EntityId } from "./database-v2.contract";
import { isEmail, parseStaffAccessResponse, parseV2EmployeeListResponse } from "./employee-v2.contract";
import { loadAllPages } from "./pagination";

const fetchEmployeesByBranchId = async (branchId: EntityId) => {
  return loadAllPages(async (pageNumber, limit) => {
  const response = await axios.get<ApiEnvelope<unknown>>(`/employee/read/${branchId}`, { params: { page: pageNumber, limit } });
  const page = parseV2EmployeeListResponse(response.data);
  if (!page) throw new TypeError("Invalid employee list response");
  return { ...response, data: { ...response.data, DT: [...page.employees] as EmployeeDto[] } };
  });
};

const createEmployee = (employee: CreateEmployeeInput) => {
  if (!parseV2EntityId(employee.branchId)) throw new TypeError("Invalid employee branch ID");
  if (employee.accountId !== null && !parseV2EntityId(employee.accountId)) throw new TypeError("Invalid employee account ID");
  return axios.post<ApiEnvelope<EmployeeDto>>("/employee/create", employee);
};

const updateEmployee = (employeeId: EntityId, employee: UpdateEmployeeInput) => {
  return axios.put<ApiEnvelope<EmployeeDto>>(`/employee/update/${employeeId}`, employee);
};

const deleteEmployee = (employeeId: EntityId) => {
  return axios.delete<ApiEnvelope<null>>(`/employee/delete/${employeeId}`);
};

export {
  fetchEmployeesByBranchId,
  createEmployee,
  updateEmployee,
  deleteEmployee,
};

const requireId = (value: EntityId): string => {
  const id = parseV2EntityId(value);
  if (!id) throw new TypeError("Invalid employee assignment ID");
  return id;
};
/** Without an email the account is removed from the employee. */
export const linkEmployeeAccount = (employeeId: EntityId, email: string | null) => {
  if (email !== null && !isEmail(email)) throw new TypeError("Invalid employee account email");
  return axios.put<ApiEnvelope<EmployeeDto>>(`/employee/${requireId(employeeId)}/account`, email === null ? { accountId: null } : { email });
};
export const transferEmployee = (employeeId: EntityId, branchId: EntityId) =>
  axios.put<ApiEnvelope<EmployeeDto>>(`/employee/${requireId(employeeId)}/transfer`, { branchId: requireId(branchId) });
const staffAccess = (body: unknown): StaffAccessDto => {
  const access = parseStaffAccessResponse(body);
  if (!access) throw new TypeError("Invalid staff access response");
  return access;
};
export const fetchStaffAccess = async (employeeId: EntityId): Promise<StaffAccessDto> =>
  staffAccess((await axios.get<unknown>(`/staff/${requireId(employeeId)}/grants`)).data);
/** Leaves the employee with this role at the branch, or with none. */
export const replaceStaffRole = async (employeeId: EntityId, grant: { roleCode: string; branchId: EntityId } | null): Promise<StaffAccessDto> =>
  staffAccess((await axios.put<unknown>(`/staff/${requireId(employeeId)}/grants`, {
    grants: grant ? [{ roleCode: grant.roleCode, branchId: requireId(grant.branchId) }] : [],
  })).data);
