import { createSlice, createAsyncThunk, type PayloadAction } from "@reduxjs/toolkit";
import { isAxiosError } from "axios";
import { shopKey } from "../../config/shop";
import {
  loginUser,
  updateUserById,
  updatePasswordById,
} from "../../services/userService";
import type {
  UpdatePasswordInput,
  UpdateProfileInput,
  UserDto,
  UserSession,
} from "../../types/auth";
import type { ApiEnvelope, EntityId } from "../../types/http";

interface UserState {
  currentUser: UserSession | null;
  isAuthenticated: boolean;
  loading: boolean;
  error: string | null;
  profileRequestId: string | null;
  loginRequestId: string | null;
  sessionEpoch: number;
}

interface LoginInput {
  emailOrPhone: string;
  password: string;
  recaptchaToken?: string;
}

interface UpdateUserInput {
  userId: EntityId;
  updatedData: UpdateProfileInput;
}

interface UpdatePasswordCommand {
  userId: EntityId;
  updatedPassword: UpdatePasswordInput;
}

const apiErrorMessage = (error: unknown, fallback: string): string => {
  if (!isAxiosError<ApiEnvelope<unknown>>(error)) return fallback;
  return error.response?.data?.EM || fallback;
};

const readPersistedUser = (): UserSession | null => {
  const value = sessionStorage.getItem(shopKey("user"));
  if (!value) return null;
  try {
    return JSON.parse(value) as UserSession;
  } catch {
    sessionStorage.removeItem(shopKey("user"));
    return null;
  }
};

// Async thunk để đăng nhập người dùng
export const loginByUser = createAsyncThunk<
  UserSession,
  LoginInput,
  { rejectValue: string; state: { user: UserState } }
>(
  "user/login",
  async ({ emailOrPhone, password, recaptchaToken }, { rejectWithValue, getState, requestId, signal }) => {
    try {
      let response = await loginUser(emailOrPhone, password, recaptchaToken);
      // An obsolete result must not become a session boundary in the root store.
      if (signal.aborted || getState().user.loginRequestId !== requestId) {
        return rejectWithValue("Yêu cầu đăng nhập đã kết thúc.");
      }
      if (response && response.data && +response.data.EC === 0) {
        return response.data.DT;
      } else {
        // Nếu API trả về lỗi
        return rejectWithValue(response.data.EM || "Đăng nhập thất bại");
      }
    } catch (error: unknown) {
      return rejectWithValue(apiErrorMessage(error, "Lỗi kết nối đến server"));
    }
  }
);
export const updateUserThunk = createAsyncThunk<
  UserDto,
  UpdateUserInput,
  { rejectValue: string }
>(
  "user/update",
  async ({ userId, updatedData }, { rejectWithValue }) => {
    try {
      const response = await updateUserById(userId, updatedData);

      if (response && response.data && +response.data.EC === 0) {
        const updatedUser = response.data.DT;

        return updatedUser;
      } else {
        return rejectWithValue(response.data.EM || "Cập nhật thất bại");
      }
    } catch (error: unknown) {
      return rejectWithValue(apiErrorMessage(error, "Lỗi khi cập nhật thông tin"));
    }
  }
);
export const updatePasswordThunk = createAsyncThunk<
  void,
  UpdatePasswordCommand,
  { rejectValue: string }
>(
  "user/updatePassword",
  async ({ userId, updatedPassword }, { rejectWithValue }) => {
    try {
      const response = await updatePasswordById(userId, updatedPassword);

      if (response && response.data) {
        if (+response.data.EC === 0) {
          return;
        } else if (+response.data.EC === 1) {
          return rejectWithValue(response.data.EM);
        }
      }
      return rejectWithValue("Không thể cập nhật mật khẩu");
    } catch (error: unknown) {
      return rejectWithValue(apiErrorMessage(error, "Lỗi khi cập nhật mật khẩu"));
    }
  }
);
const persistedUser = readPersistedUser();

const initialState: UserState = {
  currentUser: persistedUser,
  isAuthenticated: Boolean(persistedUser?.token),
  loading: false,
  error: null,
  profileRequestId: null,
  loginRequestId: null,
  sessionEpoch: 0,
};

const persistSession = (session: UserSession) => {
  sessionStorage.setItem(shopKey("token"), session.token);
  sessionStorage.setItem(shopKey("role"), session.userRole.name);
  sessionStorage.setItem(shopKey("userId"), JSON.stringify(session.userId));
  sessionStorage.setItem(shopKey("user"), JSON.stringify(session));
};

const userSlice = createSlice({
  name: "user",
  initialState,
  reducers: {
    logout: (state) => {
      state.sessionEpoch = (state.sessionEpoch ?? 0) + 1;
      state.currentUser = null;
      state.isAuthenticated = false;
      state.error = null;
      state.loading = false;
      state.profileRequestId = null;
      state.loginRequestId = null;
      sessionStorage.removeItem(shopKey("user"));
      sessionStorage.removeItem(shopKey("token"));
      sessionStorage.removeItem(shopKey("role"));
      sessionStorage.removeItem(shopKey("userId"));
    },
    clearError: (state) => {
      state.error = null;
    },
    setUser: (state, action: PayloadAction<UserSession>) => {
      state.sessionEpoch = (state.sessionEpoch ?? 0) + 1;
      state.profileRequestId = null;
      state.loginRequestId = null;
      state.loading = false;
      state.error = null;
      state.currentUser = action.payload;
      state.isAuthenticated = true;
      persistSession(action.payload);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loginByUser.pending, (state, action) => {
        state.loginRequestId = action.meta.requestId;
        state.profileRequestId = null;
        state.loading = true;
        state.error = null;
      })
      .addCase(loginByUser.fulfilled, (state, action) => {
        if (state.loginRequestId !== action.meta.requestId) return;
        state.sessionEpoch = (state.sessionEpoch ?? 0) + 1;
        state.loginRequestId = null;
        state.loading = false;
        state.error = null;
        state.currentUser = action.payload;
        state.isAuthenticated = true;
        persistSession(action.payload);
      })
      .addCase(loginByUser.rejected, (state, action) => {
        if (state.loginRequestId !== action.meta.requestId) return;
        state.loginRequestId = null;
        state.loading = false;
        state.error = action.meta.aborted ? null : action.payload ?? "Đăng nhập thất bại";
      })
      .addCase(updateUserThunk.pending, (state, action) => {
        if (!state.isAuthenticated || state.currentUser?.userId !== action.meta.arg.userId) return;
        state.profileRequestId = action.meta.requestId;
        state.loading = true;
        state.error = null;
      })
      .addCase(updateUserThunk.fulfilled, (state, action) => {
        if (state.profileRequestId !== action.meta.requestId || state.currentUser?.userId !== action.meta.arg.userId) return;
        state.profileRequestId = null;
        state.loading = false;
        if (state.currentUser) {
          state.currentUser = { ...state.currentUser, ...action.payload };
          sessionStorage.setItem(shopKey("user"), JSON.stringify(state.currentUser));
        }
      })
      .addCase(updateUserThunk.rejected, (state, action) => {
        if (state.profileRequestId !== action.meta.requestId) return;
        state.profileRequestId = null;
        state.loading = false;
        state.error = action.payload ?? "Cập nhật thất bại";
      });
  },
});

export const { logout, clearError, setUser } = userSlice.actions;
export default userSlice.reducer;
