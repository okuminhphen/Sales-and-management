import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { isAxiosError } from "axios";
import {
  createOrder,
  deleteOrder,
  fetchAllOrders,
  fetchOrdersByBranch,
  getOrder,
  getOrdersByUserId,
  updateOrderStatus,
} from "../../services/orderService";
import type { UserSession } from "../../types/auth";
import type { ApiEnvelope, EntityId } from "../../types/http";
import type {
  CreatedOrderDto,
  CreateOrderInput,
  FetchOrdersInput,
  OrderDto,
  UpdateOrderStatusInput,
} from "../../types/order";

interface OrderState {
  orders: OrderDto[];
  tempOrder: ApiEnvelope<CreatedOrderDto> | null;
  status: "idle" | "loading" | "succeeded" | "failed";
  error: string | null;
  listRequestId: string | null;
  detailRequestId: string | null;
  branchScope: string | null;
  cacheScope: "customer" | "admin" | null;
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

export const fetchOrdersThunk = createAsyncThunk<
  OrderDto[],
  FetchOrdersInput,
  OrderThunkConfig
>("order/fetchOrders", async ({ role, branchId }, { rejectWithValue }) => {
  try {
    if (role !== "SUPER_ADMIN" && role !== "STORE_OWNER" && role !== "BRANCH_MANAGER") {
      return rejectWithValue("Role không hợp lệ!");
    }
    if (role === "BRANCH_MANAGER" && !branchId) {
      return rejectWithValue("Không xác định được chi nhánh!");
    }

    const response =
      role === "BRANCH_MANAGER"
        ? await fetchOrdersByBranch(branchId as string)
        : await fetchAllOrders();
    if (Number(response.data.EC) !== 0) {
      return rejectWithValue(response.data.EM);
    }
    return response.data.DT;
  } catch (error) {
    return rejectWithValue(apiErrorMessage(error, "Lỗi khi lấy đơn hàng!"));
  }
});

export const updateAdminOrderStatusThunk = createAsyncThunk<
  OrderDto,
  UpdateOrderStatusInput,
  OrderThunkConfig
>(
  "order/updateAdminOrderStatus",
  async ({ orderId, updatedData }, { rejectWithValue }) => {
    try {
      const response = await updateOrderStatus(orderId, updatedData);
      if (Number(response.data.EC) !== 0) {
        return rejectWithValue(response.data.EM || "Không thể cập nhật đơn hàng!");
      }
      return response.data.DT;
    } catch (error) {
      return rejectWithValue(
        apiErrorMessage(error, "Lỗi khi cập nhật đơn hàng!"),
      );
    }
  },
);

export const deleteAdminOrderThunk = createAsyncThunk<
  EntityId,
  EntityId,
  OrderThunkConfig
>("order/deleteAdminOrder", async (orderId, { rejectWithValue }) => {
  try {
    const response = await deleteOrder(orderId);
    if (Number(response.data.EC) !== 0) {
      return rejectWithValue(response.data.EM || "Không thể xóa đơn hàng!");
    }
    return orderId;
  } catch (error) {
    return rejectWithValue(apiErrorMessage(error, "Lỗi khi xóa đơn hàng!"));
  }
});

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

export const createOrderThunk = createAsyncThunk<
  ApiEnvelope<CreatedOrderDto>,
  CreateOrderInput,
  OrderThunkConfig
>("order/createOrder", async (orderData, { getState, rejectWithValue }) => {
  try {
    if (!getState().user.currentUser?.userId) {
      return rejectWithValue("Người dùng chưa đăng nhập!");
    }
    const response = await createOrder(orderData);
    if (Number(response.data.EC) !== 0) {
      return rejectWithValue(response.data.EM);
    }
    return response.data;
  } catch (error) {
    if (isAxiosError<ApiEnvelope<unknown>>(error) && (error.response?.status === 400
      || (error.response?.status === 409 && error.response.data.EM === "Checkout cannot be completed"))) {
      const rejected = new Error(apiErrorMessage(error, "Checkout bị từ chối"));
      rejected.name = "CheckoutRejected";
      throw rejected;
    }
    return rejectWithValue(apiErrorMessage(error, "Lỗi khi tạo đơn hàng!"));
  }
});

export const updateOrderStatusThunk = createAsyncThunk<
  OrderDto,
  UpdateOrderStatusInput,
  OrderThunkConfig
>(
  "order/updateOrderStatus",
  async ({ orderId, updatedData }, { rejectWithValue }) => {
    try {
      const response = await updateOrderStatus(orderId, updatedData);
      if (Number(response.data.EC) !== 0) {
        return rejectWithValue(response.data.EM || "Không thể cập nhật đơn hàng!");
      }
      return response.data.DT;
    } catch (error) {
      return rejectWithValue(
        apiErrorMessage(error, "Lỗi khi cập nhật đơn hàng!"),
      );
    }
  },
);

const initialState: OrderState = {
  orders: [],
  tempOrder: null,
  status: "idle",
  error: null,
  listRequestId: null,
  detailRequestId: null,
  branchScope: null,
  cacheScope: null,
};

const upsertOrder = (state: OrderState, updatedOrder: OrderDto): void => {
  if (state.branchScope && state.branchScope !== updatedOrder.branchId) return;
  const index = state.orders.findIndex((order) => order.id === updatedOrder.id);
  if (index === -1) state.orders.push(updatedOrder);
  else state.orders[index] = updatedOrder;
};

const orderSlice = createSlice({
  name: "orders",
  initialState,
  reducers: {
    addOrderTemp: (
      state,
      action: PayloadAction<ApiEnvelope<CreatedOrderDto> | null>,
    ) => {
      state.tempOrder = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchOrdersThunk.pending, (state, action) => {
        state.detailRequestId = null;
        state.listRequestId = action.meta.requestId;
        const branchScope = action.meta.arg.role === "BRANCH_MANAGER" ? action.meta.arg.branchId ?? null : null;
        if (state.cacheScope !== "admin" || state.branchScope !== branchScope) state.orders = [];
        state.cacheScope = "admin";
        state.branchScope = branchScope;
        state.status = "loading";
        state.error = null;
      })
      .addCase(fetchOrdersThunk.fulfilled, (state, action) => {
        if (state.listRequestId !== action.meta.requestId) return;
        state.listRequestId = null;
        state.status = "succeeded";
        state.orders = action.payload;
      })
      .addCase(fetchOrdersThunk.rejected, (state, action) => {
        if (state.listRequestId !== action.meta.requestId) return;
        state.listRequestId = null;
        state.status = "failed";
        state.error = action.payload ?? "Lỗi khi lấy đơn hàng";
      })
      .addCase(fetchOrdersUserThunk.pending, (state, action) => {
        state.detailRequestId = null;
        if (state.cacheScope === "admin") state.orders = [];
        state.cacheScope = "customer";
        state.listRequestId = action.meta.requestId;
        state.branchScope = null;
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
        if (state.cacheScope === "admin") state.orders = [];
        state.cacheScope = "customer";
        state.branchScope = null;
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
      })
      .addCase(createOrderThunk.fulfilled, (state, action) => {
        state.tempOrder = action.payload;
        state.error = null;
      })
      .addCase(updateAdminOrderStatusThunk.pending, (state) => {
        if (state.cacheScope === "customer") {
          state.orders = [];
          state.listRequestId = null; state.detailRequestId = null;
        }
        state.cacheScope = "admin";
      })
      .addCase(deleteAdminOrderThunk.pending, (state) => {
        if (state.cacheScope === "customer") {
          state.orders = [];
          state.listRequestId = null; state.detailRequestId = null;
        }
        state.cacheScope = "admin";
      })
      .addCase(updateOrderStatusThunk.fulfilled, (state, action) => {
        if (state.cacheScope === "admin") return;
        state.listRequestId = null; state.detailRequestId = null; state.status = "succeeded";
        upsertOrder(state, action.payload);
        state.error = null;
      })
      .addCase(updateAdminOrderStatusThunk.fulfilled, (state, action) => {
        if (state.cacheScope !== "admin") return;
        state.listRequestId = null; state.detailRequestId = null; state.status = "succeeded";
        upsertOrder(state, action.payload);
        state.error = null;
      })
      .addCase(deleteAdminOrderThunk.fulfilled, (state, action) => {
        if (state.cacheScope !== "admin") return;
        state.listRequestId = null; state.detailRequestId = null; state.status = "succeeded";
        state.orders = state.orders.filter(
          (order) => String(order.id) !== String(action.payload),
        );
        state.error = null;
      })
      .addMatcher(
        (action): action is { type: string; payload?: string } =>
          [createOrderThunk.rejected.type, updateOrderStatusThunk.rejected.type, updateAdminOrderStatusThunk.rejected.type, deleteAdminOrderThunk.rejected.type].includes(action.type),
        (state, action) => {
          const adminMutation = action.type === updateAdminOrderStatusThunk.rejected.type || action.type === deleteAdminOrderThunk.rejected.type;
          if (adminMutation ? state.cacheScope !== "admin" : state.cacheScope === "admin") return;
          state.error = action.payload ?? "Thao tác đơn hàng thất bại";
        },
      );
  },
});

export const { addOrderTemp } = orderSlice.actions;
export default orderSlice.reducer;
