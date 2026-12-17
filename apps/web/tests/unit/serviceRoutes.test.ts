import { beforeEach, describe, expect, it, vi } from "vitest";
import axios from "../../src/middlewares/axiosConfig";
import { deleteCategory } from "../../src/services/categoryService";
import { createRole, deleteRole, getAllPermissions, updateRole } from "../../src/services/roleService";
import { deleteSize } from "../../src/services/sizeService";
import { createNewProduct, getProducts, getProductById, getRecommendProductsForUser } from "../../src/services/productService";
import { getUserById, loginUser, updateUserById } from "../../src/services/userService";
import { loginAdmin } from "../../src/services/authService";
import { createBranch, getPickupBranches, updateBranch } from "../../src/services/branchService";
import { createEmployee, updateEmployee } from "../../src/services/employeeService";
import { createStockRequest, updateStockRequestInfo } from "../../src/services/stockRequestService";
import {
  createOrder,
  fetchAllOrders,
  fetchOrdersByBranch,
  getOrder,
  getOrdersByUserId,
  updateOrderStatus,
} from "../../src/services/orderService";
import { getActiveBannerService, getAllBannersService } from "../../src/services/bannerService";
import { creatPayment } from "../../src/services/paymentService";
import { createConversation, getMessages } from "../../src/services/chatService";
import { addReview, getReviewsByProductId } from "../../src/services/reviewService";

vi.mock("../../src/middlewares/axiosConfig", () => {
  const client = {
    delete: vi.fn(),
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
  };
  return { default: client, customerApi: client, adminApi: client };
});

const v2Order = {
  id: "9007199254740993",
  code: "ORD-9007199254740993",
  customerId: "8",
  branchId: "2",
  channel: "online",
  fulfillmentType: "store_pickup",
  fulfillmentStatus: "unfulfilled",
  orderDate: "2026-09-30T00:00:00.000Z",
  totalPrice: "100000.0000",
  subtotalAmount: "120000.0000",
  discountAmount: "20000.0000",
  shippingFee: "0.0000",
  status: "PENDING",
  customerName: "Nguyễn An",
  customerEmail: null,
  customerPhone: "0900000000",
  shipment: null,
  ordersDetails: [{
    id: "12",
    orderId: "9007199254740993",
    productId: "11",
    skuSnapshot: "SKU-1",
    productName: "Áo khoác",
    productSize: "L",
    productImage: ["/uploads/orders/jacket.jpg"],
    quantity: 2,
    priceAtOrder: "60000.0000",
    discountAmount: "20000.0000",
    totalPrice: "100000.0000",
  }],
};

describe("typed service routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    [deleteCategory, "/category/delete/4"],
    [deleteRole, "/role/delete/4"],
    [deleteSize, "/size/delete/4"],
  ])("sends an identifier in the URL without an invalid Axios config", (call, url) => {
    call(4);

    expect(axios.delete).toHaveBeenCalledWith(url);
  });

  it("uses the strict V2 role and permission-management contract", () => {
    getAllPermissions();
    createRole({
      code: "WAREHOUSE_AUDITOR",
      name: "Kiểm soát kho",
      description: null,
      permissionCodes: ["inventory.read.global"],
    });
    updateRole(12, {
      name: "Kiểm soát kho cấp cao",
      description: "Đối soát tồn kho",
      permissionCodes: ["inventory.read.global", "inventory.manage.global"],
    });

    expect(axios.get).toHaveBeenCalledWith("/role/permissions");
    expect(axios.post).toHaveBeenCalledWith("/role/create", {
      code: "WAREHOUSE_AUDITOR",
      name: "Kiểm soát kho",
      description: null,
      permissionCodes: ["inventory.read.global"],
    });
    expect(axios.put).toHaveBeenCalledWith("/role/update/12", {
      name: "Kiểm soát kho cấp cao",
      description: "Đối soát tồn kho",
      permissionCodes: ["inventory.read.global", "inventory.manage.global"],
    });
  });

  it("does not send a browser-supplied user ID for personalized recommendations", () => {
    getRecommendProductsForUser();

    expect(axios.get).toHaveBeenCalledWith("/recommend-product", { params: { num: 10 } });
  });

  it("sends reCAPTCHA and validates the V2 customer login response", async () => {
    vi.mocked(axios.post).mockResolvedValue({ data: { EC: 0, EM: "ok", DT: {
      token: "signed-token",
      accountId: "9007199254740993",
      customerId: "8",
      userId: "8",
      email: "customer@example.com",
      userRole: { name: "CUSTOMER" },
    } } } as never);

    const response = await loginUser("customer@example.com", "password123", "captcha-token");

    expect(axios.post).toHaveBeenCalledWith("/login", {
      emailOrPhone: "customer@example.com",
      password: "password123",
      recaptchaToken: "captcha-token",
    });
    expect(response.data.DT).toMatchObject({
      accountId: "9007199254740993",
      customerId: "8",
      userId: "8",
    });
  });

  it("validates and adapts the V2 own-profile response", async () => {
    vi.mocked(axios.get).mockResolvedValueOnce({ data: { EC: 0, EM: "ok", DT: {
      userId: "8",
      accountId: "9007199254740993",
      email: "customer@example.com",
      username: null,
      fullname: "Nguyễn An",
      phone: null,
    } } } as never);
    vi.mocked(axios.put).mockResolvedValueOnce({ data: { EC: 0, EM: "updated", DT: {
      userId: "8",
      accountId: "9007199254740993",
      email: "customer@example.com",
      username: "nguyenan",
      fullname: "Nguyễn An",
      phone: "0900000000",
    } } } as never);

    const profile = await getUserById("8");
    const updated = await updateUserById("8", { fullname: "Nguyễn An", phone: "0900000000" });

    expect(profile.data.DT.id).toBe("8");
    expect(updated.data.DT.username).toBe("nguyenan");
    expect(axios.get).toHaveBeenCalledWith("/user/8");
    expect(axios.put).toHaveBeenCalledWith("/user/update/8", {
      fullname: "Nguyễn An",
      phone: "0900000000",
    });
    expect(() => getUserById(8 as never)).toThrow("Invalid customer ID");
  });

  it("keeps the public banner directory separate from the protected admin directory", () => {
    getActiveBannerService();
    getAllBannersService();

    expect(axios.get).toHaveBeenNthCalledWith(1, "/banner/read/active");
    expect(axios.get).toHaveBeenNthCalledWith(2, "/banner/read");
  });

  it("creates product metadata as JSON then creates V2 variants", async () => {
    vi.mocked(axios.post)
      .mockResolvedValueOnce({ data: { EC: 0, EM: "created", DT: { id: "9007199254740993" } } } as never)
      .mockResolvedValue({ data: { EC: 0, EM: "variant", DT: { id: "11" } } } as never);
    vi.mocked(axios.get).mockResolvedValue({ data: { EC: 0, EM: "variants", DT: [] } } as never);
    const form = new FormData();
    form.append("name", "Áo khoác");
    form.append("price", "129000.0000");
    form.append("categoryId", "8");
    form.append("description", "Mô tả");
    form.append("sizes", JSON.stringify([{ sizeId: "3" }]));

    const response = await createNewProduct(form);

    expect(response.data.DT.id).toBe("9007199254740993");
    expect(axios.post).toHaveBeenNthCalledWith(1, "/product/create", {
      name: "Áo khoác",
      price: "129000.0000",
      categoryId: "8",
      description: "Mô tả",
      status: "active",
    });
    expect(axios.post).toHaveBeenNthCalledWith(2, "/product/9007199254740993/variants", {
      sizeId: "3",
      sku: "HAPPY-9007199254740993-3",
      status: "active",
    });
  });

  it("adapts V2 catalog products and variants to the existing product view model", async () => {
    vi.mocked(axios.get)
      .mockResolvedValueOnce({
        data: {
          EC: 0,
          EM: "products",
          DT: [{
            id: "9007199254740993",
            categoryId: "8",
            name: "Áo khoác",
            slug: "ao-khoac",
            description: null,
            basePrice: "129000.0000",
            images: [{ url: "https://cdn.example.test/jacket.jpg" }],
          }],
          pagination: { page: 1, limit: 100, totalItems: 1, totalPages: 1 },
        },
      } as never);

    const response = await getProducts();

    expect(axios.get).toHaveBeenNthCalledWith(1, "/product/read", { params: { page: 1, limit: 100 } });
    expect(response.data.DT).toEqual([{
      id: "9007199254740993",
      categoryId: "8",
      name: "Áo khoác",
      description: null,
      price: "129000.0000",
      images: JSON.stringify([{ url: "https://cdn.example.test/jacket.jpg" }]),
      sizes: [],
    }]);
  });

  it("loads product variants with a product detail", async () => {
    vi.mocked(axios.get)
      .mockResolvedValueOnce({ data: { EC: 0, EM: "product", DT: {
        id: "7", categoryId: "8", name: "Áo", slug: "ao", description: "Mô tả",
        basePrice: "99000.0000", images: [],
      } } } as never)
      .mockResolvedValueOnce({ data: { EC: 0, EM: "variants", DT: [
        { id: "21", productId: "7", sizeId: "2", sizeName: "S" },
      ] } } as never);

    const response = await getProductById("7");

    expect(response.data.DT.sizes).toEqual([{ id: "2", name: "S", variantId: "21" }]);
  });

  it("validates an admin login response and derives its scoped branch", async () => {
    vi.mocked(axios.post).mockResolvedValue({ data: { EC: 0, EM: "ok", DT: {
      token: "signed-token", accountId: "7", adminId: "7", employeeId: "8",
      role: "BRANCH_MANAGER", roleGrants: [{ roleCode: "BRANCH_MANAGER", scope: { type: "branch", branchId: "9" } }],
    } } } as never);

    const response = await loginAdmin("manager", "password123");

    expect(response.data.DT.branchId).toBe("9");
    expect(response.data.DT.roleGrants).toHaveLength(1);
  });

  it("normalizes branch form values to the strict V2 mutation contract", async () => {
    vi.mocked(axios.post).mockResolvedValue({ data: { EC: 0, EM: "created", DT: {
      id: "3", code: "HN_01", name: "Hà Nội", address: "1 Tràng Tiền", phone: null,
      email: null, type: "branch", managerEmployeeId: null,
    } } } as never);
    vi.mocked(axios.put).mockResolvedValue({ data: { EC: 0, EM: "updated", DT: {
      id: "2", code: "HN_01", name: "Hà Nội", address: "1 Tràng Tiền", phone: null,
      email: null, type: "central", managerEmployeeId: null,
    } } } as never);

    await Promise.all([
      createBranch({ code: "HN_01", name: "Hà Nội", address: "1 Tràng Tiền", phone: "", email: "", type: "BRANCH" as never }),
      updateBranch("2", { name: "Hà Nội", address: "1 Tràng Tiền", phone: "", email: "", type: "CENTRAL" as never }),
    ]);

    expect(axios.post).toHaveBeenCalledWith("/branch/create", {
      code: "HN_01", name: "Hà Nội", address: "1 Tràng Tiền", phone: null, email: null, type: "branch",
    });
    expect(axios.put).toHaveBeenCalledWith("/branch/update/2", {
      name: "Hà Nội", address: "1 Tràng Tiền", phone: null, email: null, type: "central",
    });
  });

  it("uses the allowlisted public pickup directory instead of the protected branch directory", async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: {
      EC: 0, EM: "ok", DT: [{ id: "2", name: "HappyShop Hà Nội", address: "1 Phố Huế", type: "branch" }],
      pagination: { page: 1, limit: 100, totalItems: 1, totalPages: 1 },
    } } as never);

    await expect(getPickupBranches()).resolves.toEqual([
      { id: "2", name: "HappyShop Hà Nội", address: "1 Phố Huế", type: "branch" },
    ]);
    expect(axios.get).toHaveBeenCalledWith("/branch/pickup/read", { params: { page: 1, limit: 100 } });
  });

  it("uses the strict V2 employee create and update fields", () => {
    createEmployee({
      branchId: "2", accountId: null, code: "NV_01", fullName: "Nguyễn An",
      position: "Bán hàng", phone: null, email: "an@example.com", salary: null, hiredAt: null,
    });
    updateEmployee("5", {
      fullName: "Nguyễn An", position: null, phone: null, email: "an@example.com", salary: null, hiredAt: null,
    });

    expect(axios.post).toHaveBeenCalledWith("/employee/create", {
      branchId: "2", accountId: null, code: "NV_01", fullName: "Nguyễn An",
      position: "Bán hàng", phone: null, email: "an@example.com", salary: null, hiredAt: null,
    });
    expect(axios.put).toHaveBeenCalledWith("/employee/update/5", {
      fullName: "Nguyễn An", position: null, phone: null, email: "an@example.com", salary: null, hiredAt: null,
    });

    expect(() => createEmployee({
      branchId: 2, code: "NV_02", fullName: "Sai ID",
    } as never)).toThrow("Invalid employee branch ID");
  });

  it("keeps stock request identifiers as strings and removes unsupported top-level notes", async () => {
    vi.mocked(axios.post).mockResolvedValueOnce({ data: { EC: 0, DT: { id: "7" } } } as never);
    await createStockRequest({
      fromBranchId: "2", toBranchId: "1",
      items: [{ productSizeId: "11", quantity: 3, note: null }],
    });
    updateStockRequestInfo("7", {
      toBranchId: "1",
      items: [{ productSizeId: "11", quantity: 4, note: null }],
    });

    expect(axios.post).toHaveBeenCalledWith("/stock-requests", {
      fromBranchId: "2", toBranchId: "1",
      items: [{ productSizeId: "11", quantity: 3, note: null }],
    });
    expect(axios.put).toHaveBeenCalledWith("/stock-requests/7", {
      toBranchId: "1", items: [{ productSizeId: "11", quantity: 4, note: null }],
    });

    expect(() => createStockRequest({
      fromBranchId: 2, toBranchId: "1", items: [{ productSizeId: "11", quantity: 1 }],
    } as never)).toThrow("Invalid stock request ID");
  });

  it("sends the exact V2 online pickup checkout command", () => {
    createOrder({
      checkoutKey: "checkout:online:1",
      branchId: "2",
      recipientName: "Nguyễn An",
      recipientPhone: "0900000000",
      voucherCode: null,
      items: [{ variantId: "11", quantity: 2 }],
    });

    expect(axios.post).toHaveBeenNthCalledWith(1, "/order/create", {
      checkoutKey: "checkout:online:1", branchId: "2", recipientName: "Nguyễn An",
      recipientPhone: "0900000000", voucherCode: null, items: [{ variantId: "11", quantity: 2 }],
    });
    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(() => createOrder({
      checkoutKey: "checkout:online:1", branchId: 2, recipientName: "Nguyễn An",
      recipientPhone: "0900000000", voucherCode: null, items: [{ variantId: "11", quantity: 2 }],
    } as never)).toThrow("Invalid checkout entity ID");
  });

  it("validates V2 order detail and list responses before returning them to Redux", async () => {
    vi.mocked(axios.get)
      .mockResolvedValueOnce({ data: { EC: 0, EM: "detail", DT: v2Order } } as never)
      .mockResolvedValue({ data: {
        EC: 0,
        EM: "orders",
        DT: [v2Order],
        pagination: { page: 1, limit: 100, totalItems: 1, totalPages: 1 },
      } } as never);

    const detail = await getOrder("9007199254740993");
    const own = await getOrdersByUserId("8");
    const all = await fetchAllOrders();
    const branch = await fetchOrdersByBranch("2");

    expect(detail.data.DT.totalPrice).toBe("100000.0000");
    expect(own.data.DT[0]?.id).toBe("9007199254740993");
    expect(all.data.DT[0]?.fulfillmentStatus).toBe("unfulfilled");
    expect(branch.data.DT[0]?.ordersDetails[0]?.totalPrice).toBe("100000.0000");
    expect(axios.get).toHaveBeenNthCalledWith(1, "/order/9007199254740993");
    expect(axios.get).toHaveBeenNthCalledWith(2, "/order/read/8", { params: { page: 1, limit: 100 } });
    expect(axios.get).toHaveBeenNthCalledWith(3, "/order/read", { params: { page: 1, limit: 100 } });
    expect(axios.get).toHaveBeenNthCalledWith(4, "/order/branch/2", { params: { page: 1, limit: 100 } });
  });

  it("rejects lossy order IDs and malformed V2 order responses", async () => {
    expect(() => getOrder(9007199254740992 as never)).toThrow("Invalid order ID");

    vi.mocked(axios.get).mockResolvedValue({
      data: { EC: 0, EM: "detail", DT: { id: "7", status: "PENDING" } },
    } as never);

    await expect(getOrder("7")).rejects.toThrow("Invalid V2 order detail response");
  });

  it("creates a VNPay redirect only from an order ID and idempotency key", () => {
    creatPayment({ orderId: "7", requestKey: "payment:7:1", locale: "vn" });

    expect(axios.post).toHaveBeenCalledWith("/create-payment-url", {
      orderId: "7", requestKey: "payment:7:1", locale: "vn",
    });
    expect(() => creatPayment({ orderId: 7, requestKey: "payment:7:1" } as never))
      .toThrow("Invalid payment order ID");
  });

  it("uses the V2 conversation open and message-history routes", () => {
    createConversation();
    getMessages("7");

    expect(axios.post).toHaveBeenCalledWith("/conversation/create", {});
    expect(axios.get).toHaveBeenCalledWith("/message/get/7", { params: { limit: 50 } });
    expect(() => getMessages(7 as never)).toThrow("Invalid conversation ID");
  });

  it("sends only the strict V2 review fields and preserves string product IDs", () => {
    addReview({ productId: "9007199254740993", rating: 5, comment: "Sản phẩm tốt" });
    getReviewsByProductId("9007199254740993");

    expect(axios.post).toHaveBeenCalledWith("/review/add", {
      productId: "9007199254740993",
      rating: 5,
      comment: "Sản phẩm tốt",
    });
    expect(axios.get).toHaveBeenCalledWith("/review/product/9007199254740993", { params: { page: 1, limit: 20 } });
    expect(() => getReviewsByProductId(9007199254740992 as never))
      .toThrow("Invalid review product ID");
  });

  it("maps order cancellation to the guarded V2 transition then refreshes the order", async () => {
    vi.mocked(axios.post).mockResolvedValue({ data: { EC: 0, DT: { orderId: "7" } } } as never);
    vi.mocked(axios.get).mockResolvedValue({ data: {
      EC: 0,
      EM: "detail",
      DT: { ...v2Order, id: "7", code: "ORD-7", status: "CANCELLED",
        ordersDetails: [{ ...v2Order.ordersDetails[0], orderId: "7" }] },
    } } as never);

    await updateOrderStatus("7", { status: "CANCELLED" });

    expect(axios.post).toHaveBeenCalledWith("/order/7/cancel", {
      reason: "Cancelled by an authorized user",
    });
    expect(axios.get).toHaveBeenCalledWith("/order/7");
  });
});
