import axios from "../middlewares/axiosConfig";
import type { ApiEnvelope, EntityId, RequestPayload } from "../types/http";
import { loadAllPages } from "./pagination";

const getActiveBannerService = () => {
  return axios.get("/banner/read/active");
};
const getAllBannersService = () => {
  return loadAllPages<unknown>((page, limit) => axios.get<ApiEnvelope<unknown[]>>("/banner/read", {
    params: { page, limit },
  }));
};

const createBannerService = (bannerData: RequestPayload) => {
  return axios.post("/banner/create", bannerData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
};
const updateBannerService = (bannerId: EntityId, bannerData: RequestPayload) => {
  return axios.put(`/banner/update/${bannerId}`, bannerData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
};
const deleteBanner = (bannerId: EntityId) => {
  return axios.delete(`/banner/delete/${bannerId}`);
};
export {
  getActiveBannerService,
  createBannerService,
  updateBannerService,
  deleteBanner,
  getAllBannersService,
};
