import { beforeEach, describe, expect, it } from "vitest";
import reducer, {
  logout,
  setUser,
  updateUserThunk,
} from "../../src/store/slices/userSlice";
import type { UserSession } from "../../src/types/auth";

const session: UserSession = {
  accountId: "4" as UserSession["accountId"],
  customerId: "5" as UserSession["customerId"],
  userId: "5" as UserSession["userId"],
  email: "user@example.com",
  userRole: { name: "CUSTOMER" },
  token: "signed-token",
};

describe("user session state", () => {
  beforeEach(() => sessionStorage.clear());

  it("persists login and keeps auth claims when profile data changes", () => {
    let state = reducer(undefined, setUser(session));
    state = reducer(state, updateUserThunk.pending("request-id", { userId: "5", updatedData: { fullname: "Updated User" } }));
    state = reducer(
      state,
      updateUserThunk.fulfilled(
        {
          id: "5" as UserSession["userId"],
          accountId: "4" as UserSession["accountId"],
          username: "new-name",
          email: "user@example.com",
          fullname: "Updated User",
          phone: null,
        },
        "request-id",
        { userId: "5", updatedData: { fullname: "Updated User" } },
      ),
    );

    expect(state.currentUser).toMatchObject({
      token: "signed-token",
      userRole: { name: "CUSTOMER" },
      fullname: "Updated User",
    });
    expect(JSON.parse(sessionStorage.getItem("user") ?? "{}").token).toBe(
      "signed-token",
    );
  });

  it("clears every authentication key on logout", () => {
    sessionStorage.setItem("token", "signed-token");
    sessionStorage.setItem("role", "CUSTOMER");
    sessionStorage.setItem("userId", "5");
    const authenticated = reducer(undefined, setUser(session));

    const state = reducer(authenticated, logout());

    expect(state.isAuthenticated).toBe(false);
    expect(sessionStorage.length).toBe(0);
  });

  it.each(["logout", "switch", "same-user-new-session"])("ignores a late profile response after %s", mode => {
    const command = { userId: "5", updatedData: { fullname: "Old request" } };
    let state = reducer(undefined, setUser(session));
    state = reducer(state, updateUserThunk.pending("late", command));
    state = reducer(state, logout());
    if (mode !== "logout") state = reducer(state, setUser({ ...session, userId: mode === "switch" ? "6" : "5", customerId: mode === "switch" ? "6" : "5", token: "new-token" } as UserSession));
    const before = state.currentUser;
    state = reducer(state, updateUserThunk.fulfilled({ id: "5", accountId: "4", email: "user@example.com", username: null, fullname: "Old request", phone: null } as never, "late", command));
    expect(state.currentUser).toEqual(before);
    expect(state.isAuthenticated).toBe(mode !== "logout");
    expect(state.loading).toBe(false);
  });
});
