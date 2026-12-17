import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import { isAxiosError } from "axios";
import {
  getAllBranches,
  createBranch,
  updateBranch,
} from "../../services/branchService";
import { toast } from "react-toastify";
import type { ApiEnvelope } from "../../types/http";
import type { BranchCreateInput, BranchDto, BranchUpdateInput } from "../../types/organization";

interface BranchState {
  branches: BranchDto[];
  loading: boolean;
  error: string | null;
}

interface UpdateBranchInput {
  branchId: string;
  branchData: BranchUpdateInput;
}

const apiErrorMessage = (error: unknown, fallback: string): string => {
  if (!isAxiosError<ApiEnvelope<unknown>>(error)) return fallback;
  return error.response?.data?.EM || fallback;
};

// 🔹 Lấy danh sách chi nhánh
export const fetchBranches = createAsyncThunk<
  BranchDto[],
  void,
  { rejectValue: string }
>(
  "branch/fetchAll",
  async (_, thunkAPI) => {
    try {
      const response = await getAllBranches();
      if (+response.data.EC === 0) {
        return response.data.DT;
      } else {
        return thunkAPI.rejectWithValue(response.data.EM);
      }
    } catch {
      return thunkAPI.rejectWithValue("Không thể kết nối đến server");
    }
  }
);

// 🔹 Tạo chi nhánh mới
export const createBranchThunk = createAsyncThunk<
  BranchDto,
  BranchCreateInput,
  { rejectValue: string }
>(
  "branch/create",
  async (branchData, { rejectWithValue }) => {
    try {
      const response = await createBranch(branchData);
      if (response && response.data && +response.data.EC === 0) {
        toast.success(response.data.EM || "Tạo chi nhánh thành công");
        return response.data.DT;
      } else {
        toast.error(response.data.EM || "Tạo chi nhánh thất bại");
        return rejectWithValue(response.data.EM);
      }
    } catch (error: unknown) {
      const message = apiErrorMessage(error, "Lỗi khi tạo chi nhánh");
      toast.error(message);
      return rejectWithValue(message);
    }
  }
);

// 🔹 Cập nhật chi nhánh
export const updateBranchThunk = createAsyncThunk<
  BranchDto,
  UpdateBranchInput,
  { rejectValue: string }
>(
  "branch/update",
  async ({ branchId, branchData }, { rejectWithValue }) => {
    try {
      const response = await updateBranch(branchId, branchData);
      if (response && response.data && +response.data.EC === 0) {
        toast.success(response.data.EM || "Cập nhật chi nhánh thành công");
        return response.data.DT;
      } else {
        toast.error(response.data.EM || "Cập nhật chi nhánh thất bại");
        return rejectWithValue(response.data.EM);
      }
    } catch (error: unknown) {
      const message = apiErrorMessage(error, "Lỗi khi cập nhật chi nhánh");
      toast.error(message);
      return rejectWithValue(message);
    }
  }
);

const initialState: BranchState = {
  branches: [],
  loading: false,
  error: null,
};

const branchSlice = createSlice({
  name: "branch",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      // Fetch all
      .addCase(fetchBranches.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchBranches.fulfilled, (state, action) => {
        state.loading = false;
        state.branches = action.payload;
      })
      .addCase(fetchBranches.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload ?? "Không thể tải danh sách chi nhánh";
      })

      // Create
      .addCase(createBranchThunk.pending, (state) => {
        state.loading = true;
      })
      .addCase(createBranchThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.branches.push(action.payload);
      })
      .addCase(createBranchThunk.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload ?? "Không thể tạo chi nhánh";
      })

      // Update
      .addCase(updateBranchThunk.pending, (state) => {
        state.loading = true;
      })
      .addCase(updateBranchThunk.fulfilled, (state, action) => {
        state.loading = false;
        const index = state.branches.findIndex(
          (b) => b.id === action.payload.id
        );
        if (index !== -1) {
          state.branches[index] = action.payload;
        }
      })
      .addCase(updateBranchThunk.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload ?? "Không thể cập nhật chi nhánh";
      });
  },
});

export default branchSlice.reducer;
