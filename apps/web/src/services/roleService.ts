import { adminApi as axios } from "../middlewares/axiosConfig";
import type { ApiEnvelope, EntityId } from "../types/http";
import type { CreateRoleInput, PermissionDto, RoleDto, UpdateRoleInput } from "../types/role";

const requireRoleId = (value: EntityId): string => {
  const text = String(value);
  const id = Number(text);
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(id) || id <= 0 || id > 2_147_483_647) {
    throw new TypeError("Invalid role ID");
  }
  return text;
};

const getAllRoles = () => {
  return axios.get<ApiEnvelope<RoleDto[]>>("/role/read");
};

const getAllPermissions = () => {
  return axios.get<ApiEnvelope<PermissionDto[]>>("/role/permissions");
};

const createRole = (roleData: CreateRoleInput) => {
  return axios.post<ApiEnvelope<RoleDto>>("/role/create", roleData);
};

const updateRole = (roleId: EntityId, roleData: UpdateRoleInput) => {
  const id = requireRoleId(roleId);
  return axios.put<ApiEnvelope<RoleDto>>(`/role/update/${id}`, roleData);
};
const deleteRole = (roleId: EntityId) => {
  const id = requireRoleId(roleId);
  return axios.delete<ApiEnvelope<null>>(`/role/delete/${id}`);
};
export { getAllRoles, getAllPermissions, createRole, updateRole, deleteRole };
