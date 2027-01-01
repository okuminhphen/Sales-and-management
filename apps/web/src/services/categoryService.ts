import axios from "../middlewares/axiosConfig";
import type { ApiEnvelope, EntityId, RequestPayload } from "../types/http";
import { loadAllPages } from "./pagination";

const getAllCategorys = () => {
  return loadAllPages<unknown>((page, limit) => axios.get<ApiEnvelope<unknown[]>>("/category/read", {
    params: { page, limit },
  }));
};

const createCategory = (categoryData: RequestPayload) => {
  return axios.post(`/category/create`, categoryData);
};

const updateCategory = (categoryId: EntityId, categoryData: RequestPayload) => {
  return axios.put(`/category/update/${categoryId}`, categoryData);
};
const deleteCategory = (categoryId: EntityId) => {
  return axios.delete(`/category/delete/${categoryId}`);
};
export { getAllCategorys, createCategory, updateCategory, deleteCategory };
