import { apiErrorMessage, apiMessage } from "../../utils/apiMessage";
import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { toast } from "react-toastify";
import {
  approveStockRequest,
  createStockRequest,
  deleteStockRequest,
  getMyStockRequests,
  getPendingStockRequests,
  rejectStockRequest,
  updateStockRequestInfo,
} from "../../services/stockRequestService";
import type {
  CreateStockRequestInput,
  StockRequestDto,
  UpdateStockRequestInput,
} from "../../types/inventory";
import { StockRequestRecoveryError } from "../../services/stockRequestRecovery";

const requestError = (error: unknown, fallback: string): string =>
  error instanceof StockRequestRecoveryError ? error.message : apiErrorMessage(error, fallback);

interface StockRequestState {
  requests: StockRequestDto[];
  loading: boolean;
  error: string | null;
  selectedRequest: StockRequestDto | null;
  requestId: string | null;
}

interface UpdateStockRequestCommand {
  id: string;
  data: UpdateStockRequestInput;
}

interface RejectStockRequestCommand {
  id: string;
  note: string;
}

export const fetchMyStockRequests = createAsyncThunk<
  StockRequestDto[],
  string,
  { rejectValue: string }
>("stockRequest/fetchMy", async (branchId, { rejectWithValue }) => {
  try {
    const response = await getMyStockRequests(branchId);
    return Number(response.data.EC) === 0
      ? response.data.DT
      : rejectWithValue(apiMessage(response.data.EM, "Không thể tải danh sách yêu cầu"));
  } catch (error: unknown) {
    return rejectWithValue(requestError(error, "Không thể tải danh sách yêu cầu"));
  }
});

export const createStockRequestThunk = createAsyncThunk<
  StockRequestDto,
  CreateStockRequestInput,
  { rejectValue: string }
>("stockRequest/create", async (data, { rejectWithValue }) => {
  try {
    const response = await createStockRequest(data);
    if (Number(response.data.EC) === 0) {
      toast.success("Tạo yêu cầu thành công");
      return response.data.DT;
    }
    const message = apiMessage(response.data.EM, "Không thể tạo yêu cầu");
    toast.error(message);
    return rejectWithValue(message);
  } catch (error: unknown) {
    const message = requestError(error, "Lỗi khi tạo yêu cầu");
    toast.error(message);
    return rejectWithValue(message);
  }
});

export const updateStockRequestInfoThunk = createAsyncThunk<
  void,
  UpdateStockRequestCommand,
  { rejectValue: string }
>("stockRequest/updateInfo", async ({ id, data }, { rejectWithValue }) => {
  try {
    const response = await updateStockRequestInfo(id, data);
    if (Number(response.data.EC) === 0) {
      toast.success("Cập nhật thành công");
      return;
    }
    const message = apiMessage(response.data.EM, "Không thể cập nhật yêu cầu");
    toast.error(message);
    return rejectWithValue(message);
  } catch (error: unknown) {
    const message = requestError(error, "Lỗi khi cập nhật");
    toast.error(message);
    return rejectWithValue(message);
  }
});

export const deleteStockRequestThunk = createAsyncThunk<
  string,
  string,
  { rejectValue: string }
>("stockRequest/delete", async (id, { rejectWithValue }) => {
  try {
    const response = await deleteStockRequest(id);
    if (Number(response.data.EC) === 0) {
      toast.success("Xóa thành công");
      return id;
    }
    const message = apiMessage(response.data.EM, "Không thể xóa yêu cầu");
    toast.error(message);
    return rejectWithValue(message);
  } catch (error: unknown) {
    const message = requestError(error, "Lỗi khi xóa");
    toast.error(message);
    return rejectWithValue(message);
  }
});

export const fetchPendingStockRequests = createAsyncThunk<
  StockRequestDto[],
  void,
  { rejectValue: string }
>("stockRequest/fetchPending", async (_, { rejectWithValue }) => {
  try {
    const response = await getPendingStockRequests();
    return Number(response.data.EC) === 0
      ? response.data.DT
      : rejectWithValue(apiMessage(response.data.EM, "Không thể tải yêu cầu chờ duyệt"));
  } catch (error: unknown) {
    return rejectWithValue(requestError(error, "Không thể tải yêu cầu chờ duyệt"));
  }
});

export const approveStockRequestThunk = createAsyncThunk<
  string,
  string,
  { rejectValue: string }
>("stockRequest/approve", async (id, { rejectWithValue }) => {
  try {
    const response = await approveStockRequest(id);
    if (Number(response.data.EC) === 0) {
      toast.success("Đã duyệt yêu cầu");
      return id;
    }
    const message = apiMessage(response.data.EM, "Không thể duyệt yêu cầu");
    toast.error(message);
    return rejectWithValue(message);
  } catch (error: unknown) {
    const message = requestError(error, "Lỗi khi duyệt");
    toast.error(message);
    return rejectWithValue(message);
  }
});

export const rejectStockRequestThunk = createAsyncThunk<
  string,
  RejectStockRequestCommand,
  { rejectValue: string }
>("stockRequest/reject", async ({ id, note }, { rejectWithValue }) => {
  try {
    const response = await rejectStockRequest(id, note);
    if (Number(response.data.EC) === 0) {
      toast.success("Đã từ chối yêu cầu");
      return id;
    }
    const message = apiMessage(response.data.EM, "Không thể từ chối yêu cầu");
    toast.error(message);
    return rejectWithValue(message);
  } catch (error: unknown) {
    const message = requestError(error, "Lỗi khi từ chối");
    toast.error(message);
    return rejectWithValue(message);
  }
});

const initialState: StockRequestState = {
  requests: [],
  loading: false,
  error: null,
  selectedRequest: null,
  requestId: null,
};

const stockRequestSlice = createSlice({
  name: "stockRequest",
  initialState,
  reducers: {
    setSelectedRequest: (state, action: PayloadAction<StockRequestDto>) => {
      state.selectedRequest = action.payload;
    },
    clearSelectedRequest: (state) => {
      state.selectedRequest = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchMyStockRequests.pending, (state, action) => {
        state.requestId = action.meta.requestId;
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchMyStockRequests.fulfilled, (state, action) => {
        if (state.requestId !== action.meta.requestId) return;
        state.requestId = null;
        state.loading = false;
        state.requests = action.payload;
      })
      .addCase(fetchMyStockRequests.rejected, (state, action) => {
        if (state.requestId !== action.meta.requestId) return;
        state.requestId = null;
        state.loading = false;
        state.error = action.payload ?? "Không thể tải danh sách yêu cầu";
      })
      .addCase(fetchPendingStockRequests.pending, (state, action) => {
        state.requestId = action.meta.requestId;
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchPendingStockRequests.fulfilled, (state, action) => {
        if (state.requestId !== action.meta.requestId) return;
        state.requestId = null;
        state.loading = false;
        state.requests = action.payload;
      })
      .addCase(fetchPendingStockRequests.rejected, (state, action) => {
        if (state.requestId !== action.meta.requestId) return;
        state.requestId = null;
        state.loading = false;
        state.error = action.payload ?? "Không thể tải yêu cầu chờ duyệt";
      })
      .addCase(createStockRequestThunk.fulfilled, (state, action) => {
        state.requestId = null; state.loading = false;
        state.requests.unshift(action.payload);
      })
      .addCase(deleteStockRequestThunk.fulfilled, (state, action) => {
        state.requestId = null; state.loading = false;
        state.requests = state.requests.filter((request) => request.id !== action.payload);
      })
      .addCase(approveStockRequestThunk.fulfilled, (state, action) => {
        state.requestId = null; state.loading = false;
        state.requests = state.requests.filter((request) => request.id !== action.payload);
      })
      .addCase(rejectStockRequestThunk.fulfilled, (state, action) => {
        state.requestId = null; state.loading = false;
        state.requests = state.requests.filter((request) => request.id !== action.payload);
      });
  },
});

export const { setSelectedRequest, clearSelectedRequest } = stockRequestSlice.actions;
export default stockRequestSlice.reducer;
