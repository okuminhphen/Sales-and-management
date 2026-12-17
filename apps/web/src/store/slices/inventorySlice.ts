import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { isAxiosError } from "axios";
import { getInventoryByBranch } from "../../services/inventoryService";
import type { ApiEnvelope, EntityId } from "../../types/http";

type RequestStatus = "idle" | "loading" | "succeeded" | "failed";

interface InventoryState {
  items: unknown[];
  status: RequestStatus;
  error: string | null;
  selectedBranchId: EntityId | null;
  requestId: string | null;
}

export const fetchInventoryByBranch = createAsyncThunk<
  unknown[],
  EntityId,
  { rejectValue: string }
>(
  "inventory/fetchByBranch",
  async (branchId, { rejectWithValue }) => {
    if (!branchId) {
      return rejectWithValue("Vui lòng chọn chi nhánh");
    }
    try {
      const response = await getInventoryByBranch(branchId);
      if (response?.data && +response.data.EC === 0) {
        return response.data.DT || [];
      }

      return rejectWithValue(
        response?.data?.EM || "Không thể tải dữ liệu tồn kho"
      );
    } catch (error: unknown) {
      const message = isAxiosError<ApiEnvelope<unknown>>(error)
        ? error.response?.data?.EM
        : undefined;
      return rejectWithValue(message || "Không thể kết nối đến máy chủ");
    }
  }
);

const initialState: InventoryState = {
  items: [],
  status: "idle",
  error: null,
  selectedBranchId: null,
  requestId: null,
};

const inventorySlice = createSlice({
  name: "inventory",
  initialState,
  reducers: {
    setSelectedBranchId: (state, action: PayloadAction<EntityId | null>) => {
      state.selectedBranchId = action.payload;
      state.requestId = null;
      state.items = [];
      state.status = "idle";
      state.error = null;
    },
    clearInventoryState: (state) => {
      state.items = [];
      state.status = "idle";
      state.error = null;
      state.selectedBranchId = null;
      state.requestId = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchInventoryByBranch.pending, (state, action) => {
        state.requestId = action.meta.requestId;
        state.selectedBranchId = action.meta.arg;
        state.status = "loading";
        state.error = null;
        state.items = [];
      })
      .addCase(fetchInventoryByBranch.fulfilled, (state, action) => {
        if (state.requestId !== action.meta.requestId || state.selectedBranchId !== action.meta.arg) return;
        state.requestId = null;
        state.status = "succeeded";
        state.items = action.payload || [];
      })
      .addCase(fetchInventoryByBranch.rejected, (state, action) => {
        if (state.requestId !== action.meta.requestId) return;
        state.requestId = null;
        state.status = "failed";
        state.error = action.payload ?? "Không thể tải dữ liệu tồn kho";
      });
  },
});

export const { setSelectedBranchId, clearInventoryState } =
  inventorySlice.actions;

export default inventorySlice.reducer;
