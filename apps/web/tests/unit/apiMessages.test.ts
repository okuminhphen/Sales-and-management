import { configureStore } from "@reduxjs/toolkit";
import { AxiosError } from "axios";
import { toast } from "react-toastify";
import { afterEach, expect, it, vi } from "vitest";
import { loginAdmin as signIn } from "../../src/services/authService";
import { loginUser } from "../../src/services/userService";
import { apiMessage, loginMessage } from "../../src/utils/apiMessage";
import admin, { loginAdmin } from "../../src/store/slices/adminSlice";
import user, { loginByUser } from "../../src/store/slices/userSlice";

vi.mock("../../src/services/authService", () => ({ loginAdmin: vi.fn() }));
vi.mock("../../src/services/userService", () => ({ loginUser: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

afterEach(() => { sessionStorage.clear(); vi.clearAllMocks(); });

it("uses the Vietnamese admin success toast even when EM is English", async () => {
  vi.mocked(signIn).mockResolvedValue({ data: { EC: 0, EM: "Login successfully", DT: { token: "test" } } } as never);
  const store = configureStore({ reducer: { admin } });
  await store.dispatch(loginAdmin({ username: "shop", password: "test" })).unwrap();
  expect(toast.success).toHaveBeenCalledWith("Đăng nhập thành công");
});

it.each(["Invalid credentials", "Email not found", "Email này chưa đăng ký", "Mật khẩu sai"])(
  "hides account existence for both sign-ins (%s)", async (EM) => {
    const store = configureStore({ reducer: { admin, user } });
    const data = { EC: 1, EM, DT: null };
    vi.mocked(signIn).mockRejectedValue(new AxiosError("Unauthorized", undefined, undefined, undefined,
      { data, status: 401, headers: {}, statusText: "Unauthorized", config: {} as never }));
    vi.mocked(loginUser).mockResolvedValue({ data } as never);
    await store.dispatch(loginAdmin({ username: "shop", password: "test" }));
    await store.dispatch(loginByUser({ emailOrPhone: "shop", password: "test" }));
    expect(store.getState().admin.error).toBe("Thông tin đăng nhập không đúng");
    expect(store.getState().user.error).toBe("Thông tin đăng nhập không đúng");
    expect(toast.error).toHaveBeenCalledWith("Thông tin đăng nhập không đúng");
  },
);

it("translates actionable refusals and keeps useful Vietnamese validation", () => {
  expect(apiMessage("category_in_use", "Lỗi", 409)).toBe("Danh mục đang được sử dụng. Hãy chuyển sản phẩm và danh mục con trước khi xóa.");
  expect(apiMessage("insufficient_stock", "Lỗi", 409)).toBe("Không đủ hàng trong kho.");
  expect(apiMessage("Mã xác thực đã hết hạn", "Lỗi", 400)).toBe("Mã xác thực đã hết hạn");
  expect(apiMessage("Unexpected provider message", "Không thể lưu", 400)).toBe("Không thể lưu");
  expect(loginMessage("Xác minh reCAPTCHA thất bại", 400)).toBe("Xác minh reCAPTCHA thất bại");
  expect(loginMessage("Email chưa tồn tại sau reCAPTCHA", 401)).toBe("Thông tin đăng nhập không đúng");
});
