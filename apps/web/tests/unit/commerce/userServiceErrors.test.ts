import { configureStore } from "@reduxjs/toolkit";
import type { AxiosAdapter } from "axios";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { customerApi } from "../../../src/middlewares/axiosConfig";
import { parseV2EntityId } from "../../../src/services/database-v2.contract";
import { loginUser } from "../../../src/services/userService";
import userReducer, { loginByUser, setUser, updateUserThunk } from "../../../src/store/slices/userSlice";
import type { UserSession } from "../../../src/types/auth";

const originalAdapter = customerApi.defaults.adapter;

const makeAdapter = (data: unknown): AxiosAdapter => async (config) => ({
  config,
  data,
  headers: {},
  status: 200,
  statusText: "OK",
});

const signedInSession: UserSession = {
  accountId: parseV2EntityId("9")!,
  customerId: parseV2EntityId("7")!,
  email: "lan@example.test",
  fullname: "Lan",
  phone: "0901234567",
  token: "synthetic-token",
  userId: parseV2EntityId("7")!,
  username: "lan",
  userRole: { name: "CUSTOMER" },
};

describe("userService preserves business EM on EC !== 0 (FE-04)", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    customerApi.defaults.adapter = originalAdapter;
    sessionStorage.clear();
  });

  it("propagates reCAPTCHA EM from /login instead of misreporting a network error", async () => {
    customerApi.defaults.adapter = makeAdapter({ EC: 1, EM: "Xác minh reCAPTCHA thất bại", DT: null });
    const store = configureStore({ reducer: { user: userReducer } });

    const result = await store.dispatch(loginByUser({ emailOrPhone: "lan@example.test", password: "secret" }));

    expect(loginByUser.rejected.match(result)).toBe(true);
    expect(result.payload).toBe("Xác minh reCAPTCHA thất bại");
    expect(store.getState().user.error).toBe("Xác minh reCAPTCHA thất bại");
  });

  it("propagates translated EM from /user/update/:id instead of falling back to generic update error", async () => {
    customerApi.defaults.adapter = makeAdapter({ EC: 1, EM: "Username already exists", DT: null });
    const store = configureStore({ reducer: { user: userReducer } });
    store.dispatch(setUser(signedInSession));

    const result = await store.dispatch(updateUserThunk({
      userId: "7",
      updatedData: { username: "taken_user" },
    }));

    expect(updateUserThunk.rejected.match(result)).toBe(true);
    expect(result.payload).toBe("Tên đăng nhập đã tồn tại. Vui lòng chọn tên khác.");
    expect(store.getState().user.error).toBe("Tên đăng nhập đã tồn tại. Vui lòng chọn tên khác.");
  });

  it("still throws TypeError when EC === 0 returns a malformed session payload", async () => {
    customerApi.defaults.adapter = makeAdapter({ EC: 0, EM: "OK", DT: { malformed: true } });

    await expect(loginUser("lan@example.test", "secret")).rejects.toThrow(TypeError);
  });
});
