import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PaymentSettings from "../../../src/components/PaymentSettings/PaymentSettings";
import { adminApi } from "../../../src/middlewares/axiosConfig";

vi.mock("../../../src/middlewares/axiosConfig", () => ({ adminApi: { get: vi.fn(), put: vi.fn(), delete: vi.fn() } }));

const ipnUrl = "https://api.example.test/api/v1/vnpay/ipn";
const none = { available: true, source: null, tmnCode: null, verifiedAt: null, ipnUrl };
const own = { ...none, source: "shop", tmnCode: "NEPNHA01", verifiedAt: "2026-12-26T02:00:00.000Z" };
const answer = (data: object) => ({ data: { data } }) as never;
const refused = (status: number, code: string) => new AxiosError("refused", "ERR", undefined, undefined, { status, data: { error: { code } } } as AxiosResponse);
const secret = "a-secret-that-is-long-enough";
const open = async (config: object) => {
  vi.mocked(adminApi.get).mockResolvedValue(answer(config));
  render(<PaymentSettings />);
  await screen.findByText(ipnUrl);
};
const fill = (code: string, hashSecret: string) => {
  fireEvent.change(screen.getByLabelText(/Mã kết nối/), { target: { value: code } });
  fireEvent.change(screen.getByLabelText(/Chuỗi bí mật/), { target: { value: hashSecret } });
};
const save = () => fireEvent.click(screen.getByRole("button", { name: /^Kiểm tra và/ }));

describe("PaymentSettings", () => {
  beforeEach(() => vi.clearAllMocks());

  it("tells an owner without an account what customers can use, and connects one", async () => {
    await open(none);
    expect(screen.getByText("Chưa kết nối")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Ngừng nhận VNPay" })).not.toBeInTheDocument();
    vi.mocked(adminApi.put).mockResolvedValue(answer(own));
    fill(" NEPNHA01 ", ` ${secret} `);
    save();
    expect(await screen.findByText("Đang nhận tiền")).toBeVisible();
    expect(adminApi.put).toHaveBeenCalledWith("/payment-config/vnpay", { tmnCode: "NEPNHA01", hashSecret: secret });
    expect(screen.getByRole("status")).toHaveTextContent("NEPNHA01");
    // The secret does not stay on the screen.
    expect(screen.getByLabelText(/Chuỗi bí mật/)).toHaveValue("");
    expect(screen.getByLabelText(/Chuỗi bí mật/)).toHaveAttribute("type", "password");
  });

  it("points at the field that is wrong before asking VNPay", async () => {
    await open(none);
    fill("NEP", "short");
    save();
    expect(await screen.findByText(/đúng 8 chữ/)).toBeVisible();
    expect(screen.getByText(/ít nhất 16/)).toBeVisible();
    expect(adminApi.put).not.toHaveBeenCalled();
  });

  it.each([
    [422, "VNPAY_REJECTED", /VNPay không nhận/],
    [503, "VNPAY_UNREACHABLE", /Chưa hỏi được VNPay/],
    [429, "RATE_LIMITED", /quá nhiều lần/],
    [500, "OTHER", /Chưa lưu được/],
  ])("keeps the old account and what was typed when the answer is %s %s", async (status, code, text) => {
    await open(own);
    vi.mocked(adminApi.put).mockRejectedValue(refused(status, code));
    fill("OTHER001", secret);
    save();
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(screen.getByText("NEPNHA01")).toBeVisible();
    expect(screen.getByLabelText(/Mã kết nối/)).toHaveValue("OTHER001");
    expect(screen.getByLabelText(/Chuỗi bí mật/)).toHaveValue(secret);
  });

  it("stops only after the owner says so again", async () => {
    await open(own);
    vi.mocked(adminApi.delete).mockResolvedValue(answer(none));
    fireEvent.click(screen.getByRole("button", { name: "Ngừng nhận VNPay" }));
    expect(adminApi.delete).not.toHaveBeenCalled();
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(/khách đang trả dở/)).toBeVisible();
    fireEvent.click(dialog.getByRole("button", { name: "Ngừng nhận VNPay" }));
    expect(await screen.findByText("Chưa kết nối")).toBeVisible();
    expect(adminApi.delete).toHaveBeenCalledWith("/payment-config/vnpay");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows that happyshop uses the account of the platform", async () => {
    await open({ ...none, source: "platform" });
    expect(screen.getByText("Đang nhận tiền")).toBeVisible();
    expect(screen.getByText(/tài khoản của nền tảng/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Ngừng nhận VNPay" })).not.toBeInTheDocument();
  });

  it("offers no form when the server cannot keep a secret", async () => {
    await open({ ...none, available: false });
    expect(screen.getByText(/chưa được cài khóa/)).toBeVisible();
    expect(screen.queryByLabelText(/Mã kết nối/)).not.toBeInTheDocument();
  });

  it("offers to try again when it cannot be read, also when the answer makes no sense", async () => {
    vi.mocked(adminApi.get).mockRejectedValueOnce(refused(503, "SERVICE_UNAVAILABLE")).mockResolvedValueOnce(answer({ source: "somebody" })).mockResolvedValueOnce(answer(own));
    render(<PaymentSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Thử lại" }));
    await waitFor(() => expect(adminApi.get).toHaveBeenCalledTimes(2));
    fireEvent.click(await screen.findByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText("NEPNHA01")).toBeVisible();
  });
});
