import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { isAxiosError } from "axios";
import {
  getOrder,
  getOrdersByUserId,
} from "../../services/orderService";
import type { UserSession } from "../../types/auth";
import type { ApiEnvelope, EntityId } from "../../types/http";
import type { OrderDto } from "../../types/order";

interface OrderState {
  orders: OrderDto[];
  status: "idle" | "loading" | "succeeded" | "failed";
  error: string | null;
  listRequestId: string | null;
  detailRequestId: string | null;
}

interface OrderThunkState {
  user: { currentUser: UserSession | null };
}

interface OrderThunkConfig {
  state: OrderThunkState;
  rejectValue: string;
}

const apiErrorMessage = (error: unknown, fallback: string): string => {
  if (!isAxiosError<ApiEnvelope<unknown>>(error)) return fallback;
  return error.response?.data?.EM || fallback;
};

export const fetchOrdersUserThunk = createAsyncThunk<
  OrderDto[],
  void,
  OrderThunkConfig
>("order/fetchOrdersUser", async (_, { getState, rejectWithValue }) => {
  try {
    const userId = getState().user.currentUser?.userId;
    if (!userId) return rejectWithValue("Người dùng chưa đăng nhập!");
    const response = await getOrdersByUserId(userId);
    if (Number(response.data.EC) !== 0 || !Array.isArray(response.data.DT)) {
      return rejectWithValue(response.data.EM || "Dữ liệu đơn hàng không hợp lệ");
    }
    return response.data.DT;
  } catch (error) {
    return rejectWithValue(
      apiErrorMessage(error, "Lỗi khi lấy danh sách đơn hàng!"),
    );
  }
});

export const fetchOrderDetailThunk = createAsyncThunk<
  OrderDto,
  EntityId,
  OrderThunkConfig
>("order/fetchOrderDetail", async (orderId, { rejectWithValue }) => {
  try {
    const response = await getOrder(orderId);
    if (Number(response.data.EC) !== 0) {
      return rejectWithValue(response.data.EM || "Không thể lấy chi tiết đơn hàng!");
    }
    return response.data.DT;
  } catch (error) {
    return rejectWithValue(apiErrorMessage(error, "Lỗi khi lấy chi tiết đơn hàng!"));
  }
});

const initialState: OrderState = {
  orders: [],
  status: "idle",
  error: null,
  listRequestId: null,
  detailRequestId: null,
};

const upsertOrder = (state: OrderState, updatedOrder: OrderDto): void => {
  const index = state.orders.findIndex((order) => order.id === updatedOrder.id);
  if (index === -1) state.orders.push(updatedOrder);
  else state.orders[index] = updatedOrder;
};

const orderSlice = createSlice({
  name: "orders",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchOrdersUserThunk.pending, (state, action) => {
        state.detailRequestId = null;
        state.listRequestId = action.meta.requestId;
        state.status = "loading";
        state.error = null;
      })
      .addCase(fetchOrdersUserThunk.fulfilled, (state, action) => {
        if (state.listRequestId !== action.meta.requestId) return;
        state.listRequestId = null;
        state.status = "succeeded";
        state.orders = action.payload;
      })
      .addCase(fetchOrdersUserThunk.rejected, (state, action) => {
        if (state.listRequestId !== action.meta.requestId) return;
        state.listRequestId = null;
        state.status = "failed";
        state.error = action.payload ?? "Lỗi khi lấy đơn hàng";
      })
      .addCase(fetchOrderDetailThunk.pending, (state, action) => {
        state.listRequestId = null;
        state.detailRequestId = action.meta.requestId;
        state.status = "loading";
        state.error = null;
      })
      .addCase(fetchOrderDetailThunk.fulfilled, (state, action) => {
        if (state.detailRequestId !== action.meta.requestId) return;
        state.detailRequestId = null;
        state.status = "succeeded";
        upsertOrder(state, action.payload);
      })
      .addCase(fetchOrderDetailThunk.rejected, (state, action) => {
        if (state.detailRequestId !== action.meta.requestId) return;
        state.detailRequestId = null;
        state.status = "failed";
        state.error = action.payload ?? "Lỗi khi lấy chi tiết đơn hàng";
      });
  },
});

export default orderSlice.reducer;
