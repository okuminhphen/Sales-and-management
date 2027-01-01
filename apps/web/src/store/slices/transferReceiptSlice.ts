import { apiErrorMessage, apiMessage } from "../../utils/apiMessage";
import { createSlice, createAsyncThunk, type PayloadAction } from "@reduxjs/toolkit";
import {
  getAllTransferReceipts,
  getTransferReceiptDetail,
  approveTransferReceipt,
  rejectTransferReceipt,
  cancelTransferReceipt,
} from "../../services/transferReceiptService";
import { toast } from "react-toastify";
import type { TransferReceiptDto } from "../../types/inventory";

interface TransferReceiptState {
  receipts: TransferReceiptDto[];
  selectedReceipt: TransferReceiptDto | null;
  loading: boolean;
  error: string | null;
  detailError: string | null;
  listRequestId: string | null;
  detailRequestId: string | null;
}

interface RejectTransferInput {
  id: string;
  reason: string;
}

// Lấy danh sách tất cả phiếu chuyển kho
export const fetchTransferReceipts = createAsyncThunk<
  TransferReceiptDto[],
  void,
  { rejectValue: string }
>(
  "transferReceipt/fetchAll",
  async (_, { rejectWithValue }) => {
    try {
      const res = await getAllTransferReceipts();
      if (+res.data.EC === 0) return res.data.DT;
      return rejectWithValue(apiMessage(res.data.EM, "Không thể tải danh sách phiếu chuyển kho"));
    } catch (error: unknown) {
      return rejectWithValue(apiErrorMessage(error, "Không thể tải danh sách phiếu chuyển kho"));
    }
  }
);

// Lấy chi tiết phiếu chuyển kho
export const fetchTransferReceiptDetail = createAsyncThunk<
  TransferReceiptDto,
  string,
  { rejectValue: string }
>(
  "transferReceipt/fetchDetail",
  async (id, { rejectWithValue }) => {
    try {
      const res = await getTransferReceiptDetail(id);
      if (+res.data.EC === 0) return res.data.DT;
      return rejectWithValue(apiMessage(res.data.EM, "Không thể tải chi tiết phiếu chuyển kho"));
    } catch (error: unknown) {
      return rejectWithValue(apiErrorMessage(error, "Không thể tải chi tiết phiếu chuyển kho"));
    }
  }
);

// Duyệt phiếu chuyển kho
export const approveTransferReceiptThunk = createAsyncThunk<
  string,
  string,
  { rejectValue: string }
>(
  "transferReceipt/approve",
  async (id, { rejectWithValue }) => {
    try {
      const res = await approveTransferReceipt(id);
      if (+res.data.EC === 0) {
        toast.success("Đã duyệt phiếu chuyển kho");
        return id;
      }
      const message = apiMessage(res.data.EM, "Không thể duyệt phiếu chuyển kho");
      toast.error(message);
      return rejectWithValue(message);
    } catch (error: unknown) {
      const message = apiErrorMessage(error, "Lỗi khi duyệt phiếu chuyển kho");
      toast.error(message);
      return rejectWithValue(message);
    }
  }
);

// Từ chối phiếu chuyển kho
export const rejectTransferReceiptThunk = createAsyncThunk<
  string,
  RejectTransferInput,
  { rejectValue: string }
>(
  "transferReceipt/reject",
  async ({ id, reason }, { rejectWithValue }) => {
    try {
      const res = await rejectTransferReceipt(id, reason);
      if (+res.data.EC === 0) {
        toast.success("Đã từ chối phiếu chuyển kho");
        return id;
      }
      const message = apiMessage(res.data.EM, "Không thể từ chối phiếu chuyển kho");
      toast.error(message);
      return rejectWithValue(message);
    } catch (error: unknown) {
      const message = apiErrorMessage(error, "Lỗi khi từ chối phiếu chuyển kho");
      toast.error(message);
      return rejectWithValue(message);
    }
  }
);

// Hủy phiếu chuyển kho
export const cancelTransferReceiptThunk = createAsyncThunk<
  string,
  string,
  { rejectValue: string }
>(
  "transferReceipt/cancel",
  async (id, { rejectWithValue }) => {
    try {
      const res = await cancelTransferReceipt(id);
      if (+res.data.EC === 0) {
        toast.success("Đã hủy phiếu chuyển kho");
        return id;
      }
      const message = apiMessage(res.data.EM, "Không thể hủy phiếu chuyển kho");
      toast.error(message);
      return rejectWithValue(message);
    } catch (error: unknown) {
      const message = apiErrorMessage(error, "Lỗi khi hủy phiếu chuyển kho");
      toast.error(message);
      return rejectWithValue(message);
    }
  }
);

const initialState: TransferReceiptState = {
  receipts: [],
  selectedReceipt: null,
  loading: false,
  error: null,
  detailError: null,
  listRequestId: null,
  detailRequestId: null,
};

const transferReceiptSlice = createSlice({
  name: "transferReceipt",
  initialState,
  reducers: {
    setSelectedReceipt: (state, action: PayloadAction<TransferReceiptDto>) => {
      state.selectedReceipt = action.payload;
      state.detailRequestId = null;
    },
    clearSelectedReceipt: (state) => {
      state.selectedReceipt = null;
      state.detailError = null;
      state.detailRequestId = null;
      state.loading = Boolean(state.listRequestId);
    },
  },
  extraReducers: (builder) => {
    builder
      // Fetch all
      .addCase(fetchTransferReceipts.pending, (state, action) => {
        state.listRequestId = action.meta.requestId;
        state.error = null;
        state.loading = true;
      })
      .addCase(fetchTransferReceipts.fulfilled, (state, action) => {
        if (state.listRequestId !== action.meta.requestId) return;
        state.listRequestId = null;
        state.loading = false;
        state.receipts = action.payload || [];
      })
      .addCase(fetchTransferReceipts.rejected, (state, action) => {
        if (state.listRequestId !== action.meta.requestId) return;
        state.listRequestId = null;
        state.loading = false;
        state.error = action.payload ?? "Không thể tải danh sách phiếu chuyển kho";
      })
      // Fetch detail
      .addCase(fetchTransferReceiptDetail.pending, (state, action) => {
        state.detailRequestId = action.meta.requestId;
        state.selectedReceipt = null;
        state.detailError = null;
        state.loading = true;
      })
      .addCase(fetchTransferReceiptDetail.fulfilled, (state, action) => {
        if (state.detailRequestId !== action.meta.requestId) return;
        state.detailRequestId = null;
        state.loading = false;
        state.selectedReceipt = action.payload;
      })
      .addCase(fetchTransferReceiptDetail.rejected, (state, action) => {
        if (state.detailRequestId !== action.meta.requestId) return;
        state.detailRequestId = null;
        state.loading = false;
        state.detailError = action.payload ?? "Không thể tải chi tiết phiếu chuyển kho";
      })
      // Approve
      .addCase(approveTransferReceiptThunk.fulfilled, (state, action) => {
        state.listRequestId = null; state.detailRequestId = null; state.loading = false;
        const id = action.payload;
        state.receipts = state.receipts.map((r) =>
          r.id === id ? { ...r, status: "approved" } : r
        );
        if (state.selectedReceipt?.id === id) {
          state.selectedReceipt = {
            ...state.selectedReceipt,
            status: "approved",
          };
        }
      })
      // Reject
      .addCase(rejectTransferReceiptThunk.fulfilled, (state, action) => {
        state.listRequestId = null; state.detailRequestId = null; state.loading = false;
        const id = action.payload;
        state.receipts = state.receipts.map((r) =>
          r.id === id ? { ...r, status: "rejected" } : r
        );
        if (state.selectedReceipt?.id === id) {
          state.selectedReceipt = {
            ...state.selectedReceipt,
            status: "rejected",
          };
        }
      })
      // Cancel
      .addCase(cancelTransferReceiptThunk.fulfilled, (state, action) => {
        state.listRequestId = null; state.detailRequestId = null; state.loading = false;
        const id = action.payload;
        state.receipts = state.receipts.map((r) =>
          r.id === id ? { ...r, status: "cancelled" } : r
        );
        if (state.selectedReceipt?.id === id) {
          state.selectedReceipt = {
            ...state.selectedReceipt,
            status: "cancelled",
          };
        }
      });
  },
});

export const { setSelectedReceipt, clearSelectedReceipt } =
  transferReceiptSlice.actions;

export default transferReceiptSlice.reducer;
