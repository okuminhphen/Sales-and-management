import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../../src/middlewares/axiosConfig", () => ({ customerApi: api }));
import { getMessages } from "../../src/services/chatService";

describe("customer chat history cursor boundary", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps the latest-page request compatible and sends an exact large cursor for an older page", () => {
    getMessages("11");
    expect(api.get).toHaveBeenLastCalledWith("/message/get/11", { params: { limit: 50 } });
    getMessages("11", "9007199254740993");
    expect(api.get).toHaveBeenLastCalledWith("/message/get/11", { params: { limit: 50, beforeSeq: "9007199254740993" } });
  });

  it.each(["0", "-1", "1.5", "01", "NaN", "9223372036854775808"])("rejects invalid beforeSeq %s without making a request", cursor => {
    expect(() => getMessages("11", cursor)).toThrow("Invalid message history cursor");
    expect(api.get).not.toHaveBeenCalled();
  });
});
