import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import { isAxiosError } from "axios";
import { CatalogMutationError } from "../../services/catalogMutationError";
import {
  getProducts,
  createNewProduct,
  deleteProduct,
  updateProductAPI,
} from "../../services/productService";
import { toast } from "react-toastify";
import type { ProductDto } from "../../types/catalog";
import type { ApiEnvelope } from "../../types/http";
import type { EntityId } from "../../types/http";

type RequestStatus = "idle" | "loading" | "succeeded" | "failed";

interface ProductState {
  products: ProductDto[];
  status: RequestStatus;
  error: string | null;
  createStatus: RequestStatus;
  updateStatus: RequestStatus;
  deleteStatus: RequestStatus;
  hasLoaded: boolean;
  currentRequestId: string | null;
}

interface UpdateProductInput {
  id: EntityId;
  productData: FormData;
}

const apiErrorMessage = (error: unknown, fallback: string): string => {
  if (error instanceof CatalogMutationError) return error.message;
  if (!isAxiosError<ApiEnvelope<unknown>>(error)) return fallback;
  return error.response?.data?.EM || fallback;
};

// Fetch products
export const fetchProducts = createAsyncThunk<ProductDto[], void, { rejectValue: string }>(
  "products/fetchProducts",
  async (_, { signal }) => {
    let response = await getProducts(signal);
    return response.data.DT;
  }
);

// Create product
export const createProduct = createAsyncThunk<
  EntityId,
  FormData,
  { rejectValue: string }
>(
  "products/createProduct",
  async (productData, { rejectWithValue }) => {
    try {
      let response = await createNewProduct(productData);

      if (response.data.EC === 0) {
        toast.success(response.data.EM);
        return response.data.DT.id;
      } else {
        toast.error(response.data.EM);
        return rejectWithValue(response.data.EM);
      }
    } catch (error: unknown) {
      const errorMessage = apiErrorMessage(error, "Có lỗi xảy ra khi tạo sản phẩm");
      toast.error(errorMessage);
      return rejectWithValue(errorMessage);
    }
  }
);

// Update product
export const updateProductAction = createAsyncThunk<
  EntityId,
  UpdateProductInput,
  { rejectValue: string }
>(
  "product/updateProduct",
  async ({ id, productData }, { rejectWithValue }) => {
    try {
      let response = await updateProductAPI(id, productData);

      if (response.data.EC === 0) {
        toast.success(response.data.EM);
        return response.data.DT.id;
      } else {
        toast.error(response.data.EM);
        return rejectWithValue(response.data.EM);
      }
    } catch (error: unknown) {
      const errorMessage = apiErrorMessage(error, "Có lỗi xảy ra khi cập nhật sản phẩm");
      toast.error(errorMessage);
      return rejectWithValue(errorMessage);
    }
  }
);

// Delete product
export const deleteProductAction = createAsyncThunk<
  EntityId,
  EntityId,
  { rejectValue: string }
>(
  "products/deleteProduct",
  async (productId, { rejectWithValue }) => {
    try {
      let response = await deleteProduct(productId);

      if (response.data.EC === 0) {
        toast.success(response.data.EM);
        return productId;
      } else {
        toast.error(response.data.EM);
        return rejectWithValue(response.data.EM);
      }
    } catch (error: unknown) {
      const errorMessage = apiErrorMessage(error, "Có lỗi xảy ra khi xóa sản phẩm");
      toast.error(errorMessage);
      return rejectWithValue(errorMessage);
    }
  }
);

const initialState: ProductState = {
  products: [],
  status: "idle",
  error: null,
  createStatus: "idle",
  updateStatus: "idle",
  deleteStatus: "idle",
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
    resetCreateStatus: (state) => {
      state.createStatus = "idle";
    },
    resetUpdateStatus: (state) => {
      state.updateStatus = "idle";
    },
    resetDeleteStatus: (state) => {
      state.deleteStatus = "idle";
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
      })
      // Create product
      .addCase(createProduct.pending, (state) => {
        state.createStatus = "loading";
        state.error = null;
      })
      .addCase(createProduct.fulfilled, (state, action) => {
        state.createStatus = "succeeded";
        state.error = null;
        state.currentRequestId = null;
        state.status = state.hasLoaded ? "succeeded" : "idle";
      })
      .addCase(createProduct.rejected, (state, action) => {
        state.createStatus = "failed";
        state.error = action.payload ?? "Không thể tạo sản phẩm";
      })
      // Update product
      .addCase(updateProductAction.pending, (state) => {
        state.updateStatus = "loading";
        state.error = null;
      })
      .addCase(updateProductAction.fulfilled, (state, action) => {
        state.updateStatus = "succeeded";
        state.error = null;
        state.currentRequestId = null;
        state.status = state.hasLoaded ? "succeeded" : "idle";
      })
      .addCase(updateProductAction.rejected, (state, action) => {
        state.updateStatus = "failed";
        state.error = action.payload ?? "Không thể cập nhật sản phẩm";
      })
      // Delete product
      .addCase(deleteProductAction.pending, (state) => {
        state.deleteStatus = "loading";
        state.error = null;
      })
      .addCase(deleteProductAction.fulfilled, (state, action) => {
        state.deleteStatus = "succeeded";
        state.products = state.products.filter(
          (product) => product.id !== action.payload
        );
        state.error = null;
        state.currentRequestId = null;
        state.status = state.hasLoaded ? "succeeded" : "idle";
      })
      .addCase(deleteProductAction.rejected, (state, action) => {
        state.deleteStatus = "failed";
        state.error = action.payload ?? "Không thể xóa sản phẩm";
      });
  },
});

export const {
  clearError,
  resetCreateStatus,
  resetUpdateStatus,
  resetDeleteStatus,
} = productSlice.actions;

export default productSlice.reducer;
