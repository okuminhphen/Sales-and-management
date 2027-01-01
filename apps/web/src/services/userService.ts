import { replaceSession } from "../config/session";
import { shopKey } from "../config/shop";
import { customerApi as axios } from "../middlewares/axiosConfig";
import type { AxiosResponse } from "axios";
import type {
  RegistrationReceipt,
  UpdatePasswordInput,
  UpdateProfileInput,
  UserDto,
  UserSession,
} from "../types/auth";
import type { ApiEnvelope, EntityId } from "../types/http";
import { parseV2CustomerProfile, parseV2CustomerSession } from "./identity-v2.contract";
import { parseV2EntityId } from "./database-v2.contract";

const requireCustomerId = (value: EntityId): string => {
  const id = parseV2EntityId(value);
  if (!id) throw new TypeError("Invalid customer ID");
  return id;
};

const adaptCustomerSession = (
  response: AxiosResponse<ApiEnvelope<unknown>>,
): AxiosResponse<ApiEnvelope<UserSession>> => {
  if (Number(response.data.EC) !== 0) return response as AxiosResponse<ApiEnvelope<UserSession>>;
  const session = parseV2CustomerSession(response.data.DT);
  if (!session) {
    throw new TypeError("Invalid V2 customer session response");
  }
  return { ...response, data: { ...response.data, DT: session } };
};

const adaptCustomerProfile = (
  response: AxiosResponse<ApiEnvelope<unknown>>,
): AxiosResponse<ApiEnvelope<UserDto>> => {
  if (Number(response.data.EC) !== 0) return response as AxiosResponse<ApiEnvelope<UserDto>>;
  const profile = parseV2CustomerProfile(response.data.DT);
  if (!profile) {
    throw new TypeError("Invalid V2 customer profile response");
  }
  return { ...response, data: { ...response.data, DT: {
    id: profile.customerId,
    accountId: profile.accountId,
    email: profile.email,
    username: profile.username,
    fullname: profile.fullName,
    phone: profile.phone,
  } } };
};

const registerNewUser = (
  email: string,
  phone: string,
  username: string,
  password: string,
  emailVerificationToken?: string
) => {
  return axios.post<ApiEnvelope<RegistrationReceipt>>("/register", {
    email,
    phone,
    username,
    password,
    ...(emailVerificationToken ? { emailVerificationToken } : {}),
  });
};

const loginUser = (emailOrPhone: string, password: string, recaptchaToken?: string) => {
  return axios.post<ApiEnvelope<unknown>>("/login", {
    emailOrPhone,
    password,
    ...(recaptchaToken ? { recaptchaToken } : {}),
  }).then(adaptCustomerSession);
};

const logoutUser = () => {
  return axios.post("/logout");
};

const getUserById = (userId: EntityId) => {
  const id = requireCustomerId(userId);
  return axios.get<ApiEnvelope<unknown>>(`/user/${id}`).then(adaptCustomerProfile);
};
const updateUserById = (userId: EntityId, userData: UpdateProfileInput) => {
  const id = requireCustomerId(userId);
  const command = {
    ...(userData.username !== undefined ? { username: userData.username } : {}),
    ...(userData.fullname !== undefined ? { fullname: userData.fullname } : {}),
    ...(userData.phone !== undefined ? { phone: userData.phone } : {}),
  };
  return axios.put<ApiEnvelope<unknown>>(`/user/update/${id}`, command).then(adaptCustomerProfile);
};
const updatePasswordById = (userId: EntityId, passwordData: UpdatePasswordInput) => {
  const id = requireCustomerId(userId);
  const issuing = sessionStorage.getItem(shopKey("token"));
  return axios.put<ApiEnvelope<{ token: string } | null>>(`/user/update-password/${id}`, passwordData).then(response => {
    if (issuing && response.data.EC === 0 && response.data.DT?.token) replaceSession(issuing, response.data.DT.token);
    return response;
  });
};
export {
  registerNewUser,
  loginUser,
  logoutUser,
  getUserById,
  updateUserById,
  updatePasswordById,
};
