import { apiErrorMessage, apiMessage } from "../../utils/apiMessage";
import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import {
  getAllBranches,
  createBranch,
  updateBranch,
} from "../../services/branchService";
import { toast } from "react-toastify";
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
        return thunkAPI.rejectWithValue(apiMessage(response.data.EM, "Không thể tải danh sách chi nhánh"));
      }
    } catch (error) {
      return thunkAPI.rejectWithValue(apiErrorMessage(error, "Không thể tải danh sách chi nhánh"));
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
        toast.success("Tạo chi nhánh thành công");
        return response.data.DT;
      } else {
        const message = apiMessage(response.data.EM, "Tạo chi nhánh thất bại");
        toast.error(message);
        return rejectWithValue(message);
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
        toast.success("Cập nhật chi nhánh thành công");
        return response.data.DT;
      } else {
        const message = apiMessage(response.data.EM, "Cập nhật chi nhánh thất bại");
        toast.error(message);
        return rejectWithValue(message);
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
