import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const mockDispatch = vi.fn();
const mockGetUserById = vi.fn();

const renderAccount = () => render(
  <MemoryRouter initialEntries={["/user-account/7"]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <Routes><Route path="/user-account/:userId" element={<AccountPage />} /></Routes>
  </MemoryRouter>,
);

vi.mock("../../../src/store/hooks", () => ({
  useAppDispatch: () => mockDispatch,
  useAppSelector: (selector: (state: { user: { loading: boolean } }) => unknown) =>
    selector({ user: { loading: false } }),
}));

vi.mock("../../../src/services/userService", () => ({
  getUserById: (...args: unknown[]) => mockGetUserById(...args),
}));

vi.mock("../../../src/store/slices/userSlice", () => ({
  updatePasswordThunk: vi.fn((payload) => ({ type: "user/password", payload })),
  updateUserThunk: vi.fn((payload) => ({ type: "user/update", payload })),
}));

vi.mock("react-toastify", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

import AccountPage from "../../../src/pages/AccountPage/AccountPage";
import { updatePasswordThunk, updateUserThunk } from "../../../src/store/slices/userSlice";

const ready = async () => {
  renderAccount();
  await screen.findByDisplayValue("customer@example.com");
};
const fillPassword = (current = "old-password", next = "new-password", confirm = next) => {
  fireEvent.change(screen.getByLabelText("Mật khẩu hiện tại"), { target: { value: current } });
  fireEvent.change(screen.getByLabelText("Mật khẩu mới"), { target: { value: next } });
  fireEvent.change(screen.getByLabelText("Xác nhận mật khẩu mới"), { target: { value: confirm } });
};

describe("AccountPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUserById.mockResolvedValue({
      data: {
        DT: {
          id: "7",
          accountId: "9",
          username: null,
          fullname: null,
          email: "customer@example.com",
          phone: null,
        },
      },
    });
    mockDispatch.mockReturnValue({ unwrap: vi.fn().mockResolvedValue({ fullname: "Nguyễn An", phone: null }) });
  });

  it("keeps nullable profile values controlled and exposes labelled forms", async () => {
    renderAccount();

    expect(await screen.findByDisplayValue("customer@example.com")).toBeDisabled();
    expect(screen.getByLabelText("Tên đăng nhập")).toHaveValue("");
    expect(screen.getByLabelText("Họ và tên")).toHaveValue("");
    expect(screen.getByLabelText("Số điện thoại")).toHaveValue("");

    fireEvent.change(screen.getByLabelText("Họ và tên"), {
      target: { value: "Nguyễn An" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thông tin" }));

    await waitFor(() => expect(mockDispatch).toHaveBeenCalled());
    expect(updateUserThunk).toHaveBeenCalledWith({ userId: "7", updatedData: { fullname: "Nguyễn An" } });
  });

  it("updates only the phone when the existing full name is null", async () => {
    await ready();
    fireEvent.change(screen.getByLabelText("Số điện thoại"), { target: { value: "+84 (90) 123-4567" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thông tin" }));
    await waitFor(() => expect(updateUserThunk).toHaveBeenCalledWith({ userId: "7", updatedData: { phone: "+84 (90) 123-4567" } }));
  });

  it("does not send an unchanged profile", async () => {
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Lưu thông tin" }));
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Thông tin chưa thay đổi");
  });

  it.each(["abcdefgh", "090abc1234", "1234567", "+---()---", "1".repeat(31)])("rejects invalid phone %s before making a request", async (phone) => {
    await ready();
    fireEvent.change(screen.getByLabelText("Số điện thoại"), { target: { value: phone } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thông tin" }));
    expect(screen.getByLabelText("Số điện thoại")).toHaveAttribute("aria-invalid", "true");
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it("rejects an overlong name with an inline error", async () => {
    await ready();
    fireEvent.change(screen.getByLabelText("Họ và tên"), { target: { value: "a".repeat(256) } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thông tin" }));
    expect(screen.getByLabelText("Họ và tên")).toHaveAttribute("aria-invalid", "true");
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it("does not silently clear a populated name with whitespace", async () => {
    mockGetUserById.mockResolvedValueOnce({ data: { DT: { id: "7", accountId: "9", username: "customer", fullname: "Nguyễn An", phone: null, email: "customer@example.com" } } });
    await ready();
    fireEvent.change(screen.getByLabelText("Họ và tên"), { target: { value: " " } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thông tin" }));
    expect(screen.getByLabelText("Họ và tên")).toHaveAttribute("aria-invalid", "true");
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it("offers a retry after a profile read fails", async () => {
    mockGetUserById.mockRejectedValueOnce(new Error("offline"));
    renderAccount();
    fireEvent.click(await screen.findByRole("button", { name: "Thử tải lại tài khoản" }));
    expect(await screen.findByDisplayValue("customer@example.com")).toBeVisible();
  });

  it("keeps the edited profile after a failed save and retries without sending empty fields", async () => {
    await ready();
    mockDispatch.mockReturnValueOnce({ unwrap: () => Promise.reject("Không thể lưu hồ sơ") });
    fireEvent.change(screen.getByLabelText("Họ và tên"), { target: { value: "Nguyễn An" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thông tin" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Không thể lưu hồ sơ");
    expect(screen.getByLabelText("Họ và tên")).toHaveValue("Nguyễn An");
    fireEvent.click(screen.getByRole("button", { name: "Lưu thông tin" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Thông tin cá nhân đã được cập nhật");
    expect(updateUserThunk).toHaveBeenLastCalledWith({ userId: "7", updatedData: { fullname: "Nguyễn An" } });
  });

  it("blocks duplicate profile submits and keeps a successful save as the new baseline", async () => {
    await ready();
    let resolve!: (value: { fullname: string; phone: null }) => void;
    mockDispatch.mockReturnValueOnce({ unwrap: () => new Promise(done => { resolve = done; }) });
    fireEvent.change(screen.getByLabelText("Họ và tên"), { target: { value: "Nguyễn An" } });
    const button = screen.getByRole("button", { name: "Lưu thông tin" });
    fireEvent.submit(button.closest("form")!);
    fireEvent.submit(button.closest("form")!);
    expect(updateUserThunk).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Họ và tên")).toBeDisabled();
    await act(async () => resolve({ fullname: "Nguyễn An", phone: null }));
    fireEvent.click(button);
    expect(updateUserThunk).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("Thông tin chưa thay đổi");
  });

  it.each(["Mật khẩu hiện tại không đúng", "Không thể kết nối máy chủ", "Dịch vụ tạm thời không sẵn sàng"])("shows password failure and preserves inputs: %s", async (message) => {
    await ready();
    mockDispatch.mockReturnValueOnce({ unwrap: () => Promise.reject(message) });
    fillPassword();
    fireEvent.click(screen.getByRole("button", { name: "Cập nhật mật khẩu" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByLabelText("Mật khẩu mới")).toHaveValue("new-password");
    expect(screen.getByLabelText("Mật khẩu hiện tại")).toHaveValue("old-password");
  });

  it("sends only one password request while pending and clears fields only after success", async () => {
    await ready();
    let resolve!: () => void;
    mockDispatch.mockReturnValueOnce({ unwrap: () => new Promise<void>(done => { resolve = done; }) });
    fillPassword();
    const button = screen.getByRole("button", { name: "Cập nhật mật khẩu" });
    fireEvent.submit(button.closest("form")!);
    fireEvent.submit(button.closest("form")!);
    expect(updatePasswordThunk).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    expect(screen.getByLabelText("Mật khẩu mới")).toBeDisabled();
    expect(screen.getByLabelText("Mật khẩu mới")).toHaveValue("new-password");
    await act(async () => resolve());
    expect(screen.getByLabelText("Mật khẩu hiện tại")).toHaveValue("");
    expect(screen.getByLabelText("Mật khẩu mới")).toHaveValue("");
    expect(screen.getByLabelText("Xác nhận mật khẩu mới")).toHaveValue("");
    expect(button).toBeEnabled();
  });

  it.each([
    ["", "new-password", "new-password"],
    ["old-password", "", ""],
    ["old-password", "new-password", ""],
    ["x".repeat(129), "new-password", "new-password"],
    ["old-password", "short", "short"],
    ["old-password", "new-password", "different"],
    ["old-password", "old-password", "old-password"],
    ["old-password", "x".repeat(129), "x".repeat(129)],
  ])("rejects invalid password inputs before submitting", async (current, next, confirm) => {
    await ready();
    fillPassword(current, next, confirm);
    fireEvent.click(screen.getByRole("button", { name: "Cập nhật mật khẩu" }));
    expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
    expect(mockDispatch).not.toHaveBeenCalled();
  });
});
