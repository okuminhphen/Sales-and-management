import type { V2BackofficeSession, V2CustomerSession, V2EntityId } from "./identity-v2";

export interface AdminSession extends V2BackofficeSession {
  username?: string;
  email?: string;
}

export interface GoogleAccessTokenCredential {
  access_token: string;
}

export interface RoleDto {
  id: number;
  name: string;
}

export interface UserSession extends V2CustomerSession {
  username?: string | null;
  fullname?: string | null;
  phone?: string | null;
}

export interface UserDto {
  id: V2EntityId;
  accountId: V2EntityId;
  username: string | null;
  email: string;
  phone: string | null;
  fullname: string | null;
}

export type UpdateProfileInput = Partial<Pick<UserDto, "username" | "phone" | "fullname">>;

export interface RegistrationReceipt {
  accountId: V2EntityId;
  customerId: V2EntityId;
}

export interface UpdatePasswordInput {
  currentPassword: string;
  newPassword: string;
  confirmPassword?: string;
}
