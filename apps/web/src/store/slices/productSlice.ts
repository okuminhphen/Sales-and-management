import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import { getProducts } from "../../services/productService";
import type { ProductDto } from "../../types/catalog";

type RequestStatus = "idle" | "loading" | "succeeded" | "failed";

interface ProductState {
  products: ProductDto[];
  status: RequestStatus;
  error: string | null;
  hasLoaded: boolean;
  currentRequestId: string | null;
}

// Fetch products
export const fetchProducts = createAsyncThunk<ProductDto[], void, { rejectValue: string }>(
  "products/fetchProducts",
  async (_, { signal }) => {
    let response = await getProducts(signal);
    return response.data.DT;
  }
);

const initialState: ProductState = {
  products: [],
  status: "idle",
  error: null,
  hasLoaded: false,
  currentRequestId: null,
};

const productSlice = createSlice({
  name: "products",
  initialState,
  reducers: {
    clearError: (state) => {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      // Fetch products
      .addCase(fetchProducts.pending, (state, action) => {
        state.status = "loading";
        state.error = null;
        state.currentRequestId = action.meta.requestId;
      })
      .addCase(fetchProducts.fulfilled, (state, action) => {
        if (state.currentRequestId !== action.meta.requestId) return;
        state.status = "succeeded";
        state.products = Array.isArray(action.payload) ? action.payload : [];
        state.error = null;
        state.hasLoaded = true;
        state.currentRequestId = null;
      })
      .addCase(fetchProducts.rejected, (state, action) => {
        if (state.currentRequestId !== action.meta.requestId) return;
        if (action.meta.aborted) {
          state.status = state.hasLoaded ? "succeeded" : "idle";
          state.currentRequestId = null;
          state.error = null;
          return;
        }
        state.status = "failed";
        state.currentRequestId = null;
        state.error =
          action.payload ?? action.error?.message ?? "Không thể tải danh sách sản phẩm";
      });
  },
});

export const { clearError } = productSlice.actions;

export default productSlice.reducer;
