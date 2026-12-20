import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import { EmailNotVerifiedError } from "@/lib/auth-errors";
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
    signInMagicLink: vi.fn(),
    magicLinkVerify: vi.fn(),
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
      signIn: {
        email: authMock.signInEmail,
        social: authMock.signInSocial,
        magicLink: authMock.signInMagicLink,
      },
      magicLink: { verify: authMock.magicLinkVerify },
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
const BOB: FakeSession = { user: { id: "user-2", email: "bob@example.test", name: "Bob" } };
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

function setup({ signedIn, isPending = false }: { signedIn: boolean; isPending?: boolean }) {
  authMock.store.serverSession = signedIn ? ALICE : null;
  authMock.store.snapshot = { data: isPending ? null : authMock.store.serverSession, isPending };

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const clearSpy = vi.spyOn(queryClient, "clear");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );

  return { queryClient, clearSpy, ...renderHook(() => useAuth(), { wrapper }) };
}

/** Changes the session the way another tab or a focus refetch does: the server answer changes and the client refetches. */
async function changeSessionElsewhere(session: FakeSession | null) {
  authMock.store.serverSession = session;

  await act(async () => {
    await authMock.refetch();
  });
}

function stubLocation(path: string) {
  const [pathname, search = ""] = path.split("?");
  const location = {
    href: `http://localhost${path}`,
    origin: "http://localhost",
    pathname,
    search: search ? `?${search}` : "",
  };

  vi.stubGlobal("location", location);

  return location;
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

  afterEach(() => {
    vi.unstubAllGlobals();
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

  it("should sign up without signing the user in and point the emailed link at the app", async () => {
    const { result } = setup({ signedIn: false });

    authMock.signUpEmail.mockResolvedValue({ data: { token: null, user: ALICE.user }, error: null });

    await act(async () => {
      await result.current.register("Alice", "alice@example.test", "password-1");
    });

    expect(authMock.signUpEmail).toHaveBeenCalledWith({
      name: "Alice",
      email: "alice@example.test",
      password: "password-1",
      callbackURL: "/",
      fetchOptions: { disableSignal: true },
    });
    expect(authMock.refetch).not.toHaveBeenCalled();
    expect(result.current.user).toBeNull();
    expect(result.current.error).toBeNull();
    expect(listOrganizationsMock).not.toHaveBeenCalled();
  });

  it("should reject a failed sign-up with the auth server's message", async () => {
    const { result } = setup({ signedIn: false });
    let thrown: unknown;

    authMock.signUpEmail.mockResolvedValue({
      data: null,
      error: { code: "PASSWORD_TOO_SHORT", message: "Password too short" },
    });

    await act(async () => {
      thrown = await result.current
        .register("Alice", "alice@example.test", "123")
        .catch((error: unknown) => error);
    });

    expect(thrown).toEqual(new Error("Password too short"));
    expect(result.current.error).toBe("Password too short");
  });

  it("should reject a sign-in with an unverified email as EmailNotVerifiedError and stay signed out", async () => {
    const { result } = setup({ signedIn: false });
    let thrown: unknown;

    authMock.signInEmail.mockResolvedValue({
      data: null,
      error: { code: "EMAIL_NOT_VERIFIED", message: "Email not verified", status: 403 },
    });

    await act(async () => {
      thrown = await result.current
        .login("alice@example.test", "correct-password")
        .catch((error: unknown) => error);
    });

    expect(thrown).toBeInstanceOf(EmailNotVerifiedError);
    expect(result.current.error).toBe(
      "Your email isn't verified yet. We sent you a new verification link.",
    );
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

  it("should clear the query cache when another tab signs the user out", async () => {
    const { result, queryClient } = setup({ signedIn: true });

    await waitFor(() => expect(result.current.user?.organizations).toHaveLength(2));
    queryClient.setQueryData(["songs", "org-1"], [{ id: "song-1" }]);

    await changeSessionElsewhere(null);

    expect(result.current.user).toBeNull();
    expect(authMock.signOut).not.toHaveBeenCalled();
    expect(cachedData(queryClient)).toEqual([]);
  });

  it("should drop the previous user's cache and load the new user's organizations when the session changes to someone else", async () => {
    const { result, queryClient } = setup({ signedIn: true });

    await waitFor(() => expect(result.current.user?.organizations).toHaveLength(2));
    queryClient.setQueryData(["songs", "org-1"], [{ id: "song-1" }]);
    listOrganizationsMock.mockResolvedValue([HOPE] as never);

    await changeSessionElsewhere(BOB);

    await waitFor(() => expect(result.current.user?.organizations).toHaveLength(1));
    expect(result.current.user).toMatchObject({ id: "user-2", organizationId: "org-2" });
    expect(queryClient.getQueryData(["songs", "org-1"])).toBeUndefined();
    expect(cachedData(queryClient)).toEqual([["orgs", "user-2"]]);
  });

  it("should keep the cache when the session first loads and when a signed-out visitor signs in", async () => {
    const { result, queryClient, clearSpy } = setup({ signedIn: true, isPending: true });

    queryClient.setQueryData(["authProviders"], { google: true });
    expect(result.current.isLoading).toBe(true);

    await changeSessionElsewhere(ALICE);
    await waitFor(() => expect(result.current.user?.organizations).toHaveLength(2));
    await changeSessionElsewhere(ALICE);

    expect(clearSpy).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(["authProviders"])).toEqual({ google: true });

    await changeSessionElsewhere(null);
    expect(clearSpy).toHaveBeenCalledTimes(1);
    queryClient.setQueryData(["authProviders"], { google: true });

    await changeSessionElsewhere(BOB);
    await waitFor(() => expect(result.current.user?.id).toBe("user-2"));

    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(["authProviders"])).toEqual({ google: true });
  });

  it("should sign a visitor in and open the organization they just joined, not the one they joined first", async () => {
    const { result } = setup({ signedIn: false });

    authMock.store.serverSession = ALICE;

    await act(async () => {
      await result.current.showOrganization({ userId: "user-1", organizationId: "org-2" });
    });

    await waitFor(() =>
      expect(result.current.user).toMatchObject({ id: "user-1", organizationId: "org-2" }),
    );
    expect(result.current.user?.organizations).toHaveLength(2);
  });

  it("should have the organizations loaded by the time a join resolves, so the next page never sees a user without one", async () => {
    const { result, queryClient } = setup({ signedIn: false });

    authMock.store.serverSession = ALICE;

    await act(async () => {
      await result.current.showOrganization({ userId: "user-1", organizationId: "org-1" });

      expect(queryClient.getQueryData(["orgs", "user-1"])).toEqual([GRACE, HOPE]);
    });
  });

  it("should refetch the organizations when a signed-in user joins another one", async () => {
    listOrganizationsMock.mockResolvedValue([GRACE] as never);

    const { result } = setup({ signedIn: true });

    await waitFor(() => expect(result.current.user?.organizations).toHaveLength(1));
    listOrganizationsMock.mockResolvedValue([GRACE, HOPE] as never);

    await act(async () => {
      await result.current.showOrganization({ userId: "user-1", organizationId: "org-2" });
    });

    await waitFor(() => expect(result.current.user?.organizationId).toBe("org-2"));
  });

  it("should sign in with an emailed link and report a spent link without touching the session", async () => {
    const { result } = setup({ signedIn: false });
    let outcomes: boolean[] = [];

    // A spent link redirects to the app, so the client hands back that page's HTML as the body.
    authMock.magicLinkVerify.mockResolvedValueOnce({ data: "<!doctype html>", error: null });

    await act(async () => {
      outcomes = [await result.current.signInWithLink("spent-token")];
    });

    expect(outcomes).toEqual([false]);
    expect(authMock.refetch).not.toHaveBeenCalled();
    expect(result.current.user).toBeNull();

    authMock.magicLinkVerify.mockImplementationOnce(async () => {
      authMock.store.serverSession = ALICE;

      return { data: { token: "session", user: ALICE.user }, error: null };
    });

    await act(async () => {
      outcomes = [await result.current.signInWithLink("fresh-token")];
    });

    expect(outcomes).toEqual([true]);
    expect(authMock.magicLinkVerify).toHaveBeenLastCalledWith({
      query: { token: "fresh-token" },
      fetchOptions: { disableSignal: true },
    });
    expect(result.current.user?.id).toBe("user-1");
  });

  it("should ask for a sign-in link without showing the loading screen, and pass on a refusal", async () => {
    const { result } = setup({ signedIn: false });

    authMock.signInMagicLink.mockResolvedValueOnce({ data: { status: true }, error: null });

    await act(async () => {
      await result.current.sendSignInLink("alice@example.test");
    });

    expect(authMock.signInMagicLink).toHaveBeenCalledWith({
      email: "alice@example.test",
      fetchOptions: { disableSignal: true },
    });
    expect(result.current.isLoading).toBe(false);

    authMock.signInMagicLink.mockResolvedValueOnce({
      data: null,
      error: { message: "Too many requests" },
    });

    await expect(result.current.sendSignInLink("alice@example.test")).rejects.toThrow(
      "Too many requests",
    );
  });

  it("should come back from a provider sign-in to the page that asked for it", async () => {
    stubLocation("/join/abc");

    const { result } = setup({ signedIn: false });

    authMock.signInSocial.mockResolvedValue({ data: {}, error: null });

    await act(async () => {
      await result.current.signInWithProvider("google", "/join/abc?auto=1");
    });

    expect(authMock.signInSocial).toHaveBeenCalledWith({
      provider: "google",
      callbackURL: "http://localhost/join/abc?auto=1",
    });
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
