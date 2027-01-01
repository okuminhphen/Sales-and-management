import { rememberReceipt } from "../../config/session";
import { loginErrorMessage, loginMessage } from "../../utils/apiMessage";
import { createSlice, createAsyncThunk, type PayloadAction } from "@reduxjs/toolkit";
import { toast } from "react-toastify";
import { shopKey } from "../../config/shop";
import { loginAdmin as loginAdminService } from "../../services/authService";
import type { AdminSession } from "../../types/auth";

interface AdminState {
  adminInfo: AdminSession | null;
  token: string | null;
  isAuthenticated: boolean;
  loading: boolean;
  error: string | null;
  loginRequestId: string | null;
}

interface LoginCredentials {
  username: string;
  password: string;
}

const readPersistedAdmin = (): AdminSession | null => {
  const value = sessionStorage.getItem(shopKey("adminInfo"));
  if (!value) return null;
  try {
    return JSON.parse(value) as AdminSession;
  } catch {
    sessionStorage.removeItem(shopKey("adminInfo"));
    return null;
  }
};

const persistedAdmin = readPersistedAdmin();
const persistedToken = sessionStorage.getItem(shopKey("adminToken"));

const initialState: AdminState = {
  adminInfo: persistedAdmin,
  token: persistedToken || null,
  isAuthenticated: Boolean(persistedToken && persistedAdmin),
  loading: false,
  error: null,
  loginRequestId: null,
};

export const loginAdmin = createAsyncThunk<
  AdminSession,
  LoginCredentials,
  { rejectValue: string }
>(
  "admin/login",
  async ({ username, password }, { rejectWithValue, getState, requestId }) => {
    try {
      const response = await loginAdminService(username, password);
      if ((getState() as { admin: AdminState }).admin.loginRequestId !== requestId) {
        return rejectWithValue("Yêu cầu đăng nhập đã kết thúc.");
      }
      if (response?.data && +response.data.EC === 0) {
        const adminData = response.data.DT;

        toast.success("Đăng nhập thành công");
        return adminData;
      }

      const errorMessage = loginMessage(response?.data?.EM);
      toast.error(errorMessage);
      return rejectWithValue(errorMessage);
    } catch (error: unknown) {
      const errorMessage = loginErrorMessage(error);
      toast.error(errorMessage);
      return rejectWithValue(errorMessage);
    }
  }
);

const adminSlice = createSlice({
  name: "admin",
  initialState,
  reducers: {
    /** The reason is shown at the sign-in, when the person did not ask to leave. */
    logoutAdmin: (state, { payload: reason }: PayloadAction<string | undefined>) => {
      state.adminInfo = null;
      state.token = null;
      state.isAuthenticated = false;
      state.loginRequestId = null;
      state.loading = false;
      state.error = reason ?? null;
      sessionStorage.removeItem(shopKey("adminInfo"));
      sessionStorage.removeItem(shopKey("adminToken"));
    },
    clearAdminError: (state) => {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loginAdmin.pending, (state, action) => {
        state.loginRequestId = action.meta.requestId;
        state.loading = true;
        state.error = null;
      })
      .addCase(loginAdmin.fulfilled, (state, action) => {
        if (state.loginRequestId !== action.meta.requestId) return;
        state.loginRequestId = null;
        state.loading = false;
        state.adminInfo = action.payload;
        state.token = action.payload?.token || null;
        state.isAuthenticated = true;
        if (action.payload) {
          sessionStorage.setItem(shopKey("adminInfo"), JSON.stringify(action.payload));
          if (action.payload.token) {
            rememberReceipt(action.payload.token);
            sessionStorage.setItem(shopKey("adminToken"), action.payload.token);
          }
        }
      })
      .addCase(loginAdmin.rejected, (state, action) => {
        if (state.loginRequestId !== action.meta.requestId) return;
        state.loginRequestId = null;
        state.loading = false;
        state.error = action.payload ?? "Đăng nhập thất bại";
      });
  },
});

export const { logoutAdmin, clearAdminError } = adminSlice.actions;
export default adminSlice.reducer;
