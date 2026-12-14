import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import { reportUnauthorized } from "@/lib/unauthorized";
import { createOrganizationFn, listOrganizationsFn } from "@/server/functions/organizations";

type FakeSession = { user: { id: string; email: string; name: string } };

const authMock = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const store = {
    // What the auth server holds; the hook only sees it after a refetch, like the real client.
    serverSession: null as FakeSession | null,
    snapshot: { data: null as FakeSession | null, isPending: false },
  };

  const refetch = vi.fn(async () => {
    store.snapshot = { data: store.serverSession, isPending: false };
    listeners.forEach((listener) => listener());
  });

  return {
    store,
    listeners,
    refetch,
    signInEmail: vi.fn(),
    signUpEmail: vi.fn(),
    signInSocial: vi.fn(),
    signOut: vi.fn(),
    requestPasswordReset: vi.fn(),
    resetPassword: vi.fn(),
  };
});

vi.mock("@/lib/auth-client", async () => {
  const { useSyncExternalStore } = await import("react");

  return {
    authClient: {
      useSession: () => {
        const snapshot = useSyncExternalStore(
          (listener) => {
            authMock.listeners.add(listener);

            return () => authMock.listeners.delete(listener);
          },
          () => authMock.store.snapshot,
        );

        return { ...snapshot, refetch: authMock.refetch };
      },
      signIn: { email: authMock.signInEmail, social: authMock.signInSocial },
      signUp: { email: authMock.signUpEmail },
      signOut: authMock.signOut,
      requestPasswordReset: authMock.requestPasswordReset,
      resetPassword: authMock.resetPassword,
    },
  };
});

vi.mock("@/server/functions/organizations", () => ({
  listOrganizationsFn: vi.fn(),
  createOrganizationFn: vi.fn(),
}));

const ALICE: FakeSession = { user: { id: "user-1", email: "alice@example.test", name: "Alice" } };
const GRACE = {
  id: "org-1",
  name: "Grace Church",
  role: "owner" as const,
  createdAt: "2026-01-01T00:00:00.000Z",
};
const HOPE = {
  id: "org-2",
  name: "Hope Chapel",
  role: "member" as const,
  createdAt: "2026-02-01T00:00:00.000Z",
};
const listOrganizationsMock = vi.mocked(listOrganizationsFn);
const createOrganizationMock = vi.mocked(createOrganizationFn);

// The mounted (now disabled) organizations query re-registers itself after a clear, so emptiness means no data.
function cachedData(queryClient: QueryClient) {
  return queryClient
    .getQueryCache()
    .getAll()
    .filter((query) => query.state.data !== undefined)
    .map((query) => query.queryKey);
}

function setup({ signedIn }: { signedIn: boolean }) {
  authMock.store.serverSession = signedIn ? ALICE : null;
  authMock.store.snapshot = { data: authMock.store.serverSession, isPending: false };

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );

  return { queryClient, ...renderHook(() => useAuth(), { wrapper }) };
}

describe("useAuth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    listOrganizationsMock.mockResolvedValue([GRACE, HOPE] as never);
    authMock.signInEmail.mockImplementation(async () => {
      authMock.store.serverSession = ALICE;

      return { data: ALICE, error: null };
    });
    authMock.signOut.mockImplementation(async () => {
      authMock.store.serverSession = null;

      return { data: { success: true }, error: null };
    });
  });

  it("should have no user while signed out and not ask for organizations", () => {
    const { result } = setup({ signedIn: false });

    expect(result.current.user).toBeNull();
    expect(result.current.isLoading).toBe(false);
    expect(listOrganizationsMock).not.toHaveBeenCalled();
  });

  it("should sign in and expose the user with their organizations, the first one active", async () => {
    const { result } = setup({ signedIn: false });

    await act(async () => {
      await result.current.login("alice@example.test", "correct-password");
    });

    expect(authMock.signInEmail).toHaveBeenCalledWith({
      email: "alice@example.test",
      password: "correct-password",
      fetchOptions: { disableSignal: true },
    });
    await waitFor(() => expect(result.current.user?.organizations).toHaveLength(2));
    expect(result.current.user).toMatchObject({
      id: "user-1",
      email: "alice@example.test",
      name: "Alice",
      organizationId: "org-1",
    });
    expect(result.current.user?.organizations[1]).toEqual({
      id: "org-2",
      organizationId: "org-2",
      organizationName: "Hope Chapel",
      role: "member",
      createdAt: "2026-02-01T00:00:00.000Z",
    });
    expect(result.current.error).toBeNull();
  });

  it("should reject a failed sign-in with the auth server's message and stay signed out", async () => {
    const { result } = setup({ signedIn: false });
    let thrown: unknown;

    authMock.signInEmail.mockResolvedValue({
      data: null,
      error: { message: "Invalid email or password" },
    });

    await act(async () => {
      thrown = await result.current
        .login("alice@example.test", "wrong")
        .catch((error: unknown) => error);
    });

    expect(thrown).toEqual(new Error("Invalid email or password"));
    expect(result.current.error).toBe("Invalid email or password");
    expect(result.current.user).toBeNull();
    expect(authMock.refetch).not.toHaveBeenCalled();
  });

  it("should sign out and clear the query cache", async () => {
    const { result, queryClient } = setup({ signedIn: true });

    await waitFor(() => expect(result.current.user?.organizations).toHaveLength(2));
    queryClient.setQueryData(["songs", "org-1"], [{ id: "song-1" }]);

    await act(async () => {
      await result.current.logout();
    });

    expect(authMock.signOut).toHaveBeenCalledWith({ fetchOptions: { disableSignal: true } });
    expect(result.current.user).toBeNull();
    expect(queryClient.getQueryData(["songs", "org-1"])).toBeUndefined();
    expect(cachedData(queryClient)).toEqual([]);
  });

  it("should switch the active organization and ignore one the user does not belong to", async () => {
    const { result } = setup({ signedIn: true });

    await waitFor(() => expect(result.current.user?.organizationId).toBe("org-1"));

    act(() => result.current.switchOrganization("org-2"));
    expect(result.current.user?.organizationId).toBe("org-2");

    act(() => result.current.switchOrganization("org-unknown"));
    expect(result.current.user?.organizationId).toBe("org-1");
  });

  it("should create an organization, add it to the list and make it active", async () => {
    const created = {
      id: "org-3",
      name: "New Life",
      role: "owner" as const,
      createdAt: "2026-03-01T00:00:00.000Z",
    };
    const { result } = setup({ signedIn: true });

    createOrganizationMock.mockResolvedValue(created as never);
    await waitFor(() => expect(result.current.user?.organizations).toHaveLength(2));

    await act(async () => {
      await result.current.createOrganization("New Life");
    });

    expect(createOrganizationMock).toHaveBeenCalledWith({ data: { name: "New Life" } });
    expect(
      result.current.user?.organizations.map((organization) => organization.organizationName),
    ).toEqual(["Grace Church", "Hope Chapel", "New Life"]);
    expect(result.current.user?.organizationId).toBe("org-3");
  });

  it("should sign out and clear the cache when a server function reports the session is gone", async () => {
    const { result, queryClient } = setup({ signedIn: true });

    await waitFor(() => expect(result.current.user?.organizations).toHaveLength(2));
    queryClient.setQueryData(["songs", "org-1"], [{ id: "song-1" }]);

    act(() => reportUnauthorized());

    await waitFor(() => expect(result.current.user).toBeNull());
    expect(authMock.signOut).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(cachedData(queryClient)).toEqual([]));
  });

  it("should still drop the session when the sign-out request itself fails", async () => {
    const { result } = setup({ signedIn: true });

    await waitFor(() => expect(result.current.user).not.toBeNull());
    authMock.signOut.mockImplementation(async () => {
      authMock.store.serverSession = null;

      throw new Error("network down");
    });

    act(() => reportUnauthorized());

    await waitFor(() => expect(result.current.user).toBeNull());
  });

  it("should send the reset token along with the new password", async () => {
    const { result } = setup({ signedIn: false });

    authMock.resetPassword.mockResolvedValue({ data: { status: true }, error: null });

    await act(async () => {
      await result.current.updatePassword("new-password-1", "token-abc");
    });

    expect(authMock.resetPassword).toHaveBeenCalledWith({
      newPassword: "new-password-1",
      token: "token-abc",
    });
  });

  it("should stop listening for lost sessions once unmounted", async () => {
    const { result, unmount } = setup({ signedIn: true });

    await waitFor(() => expect(result.current.user).not.toBeNull());
    unmount();
    reportUnauthorized();

    expect(authMock.signOut).not.toHaveBeenCalled();
  });
});
