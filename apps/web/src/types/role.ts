export interface RoleDto {
  id: number;
  code: string;
  name: string;
  description: string | null;
  permissionCodes: string[];
}

export interface PermissionDto {
  code: string;
  description: string | null;
}

export interface CreateRoleInput {
  code: string;
  name: string;
  description: string | null;
  permissionCodes: string[];
}

export type UpdateRoleInput = Omit<CreateRoleInput, "code">;
