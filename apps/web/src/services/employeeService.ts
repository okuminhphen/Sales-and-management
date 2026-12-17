import { adminApi as axios } from "../middlewares/axiosConfig";
import type { ApiEnvelope, EntityId } from "../types/http";
import type { CreateEmployeeInput, EmployeeDto, UpdateEmployeeInput } from "../types/organization";
import { parseV2EntityId } from "./database-v2.contract";
import { parseV2EmployeeListResponse } from "./employee-v2.contract";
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
export const linkEmployeeAccount = (employeeId: EntityId, accountId: string | null) =>
  axios.put<ApiEnvelope<EmployeeDto>>(`/employee/${requireId(employeeId)}/account`, {
    accountId: accountId === null ? null : requireId(accountId),
  });
export const transferEmployee = (employeeId: EntityId, branchId: EntityId) =>
  axios.put<ApiEnvelope<EmployeeDto>>(`/employee/${requireId(employeeId)}/transfer`, { branchId: requireId(branchId) });
