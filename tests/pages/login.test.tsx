import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useLocation,
} from "@tanstack/react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { EmailNotVerifiedError } from "@/lib/auth-errors";
import { parseSearch, stringifySearch } from "@/lib/search-params";
import { Route as LoginRoute } from "@/routes/login";

const authMock = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const store = { isLoading: false };

  /** Runs an auth action the way the provider does: `isLoading` is true for as long as it takes. */
  function asAction<Args extends unknown[]>(implementation: (...args: Args) => Promise<void>) {
    return async (...args: Args) => {
      store.isLoading = true;
      listeners.forEach((listener) => listener());

      try {
        await implementation(...args);
      } finally {
        store.isLoading = false;
        listeners.forEach((listener) => listener());
      }
    };
  }

  const login = vi.fn();
  const register = vi.fn();

  return {
    store,
    listeners,
    login,
    register,
    actions: {
      login: asAction((...args: unknown[]) => login(...args)),
      register: asAction((...args: unknown[]) => register(...args)),
      sendPasswordResetEmail: vi.fn(),
      sendSignInLink: vi.fn(),
      signInWithProvider: vi.fn(),
    },
  };
});

vi.mock("@/hooks/use-auth", async () => {
  const { useSyncExternalStore } = await import("react");

  return {
    useAuth: () => {
      const isLoading = useSyncExternalStore(
        (listener) => {
          authMock.listeners.add(listener);

          return () => authMock.listeners.delete(listener);
        },
        () => authMock.store.isLoading,
      );

      return { ...authMock.actions, user: null, isLoading };
    },
  };
});

vi.mock("@/server/functions/auth-providers", () => ({
  getAuthProvidersFn: vi.fn().mockResolvedValue({ google: false, github: false }),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

window.scrollTo = () => {};

// The app's root swaps the page for a loading screen during every auth action, which unmounts the login form.
function AuthGate() {
  const { isLoading } = useAuth();

  return isLoading ? <p>Loading</p> : <Outlet />;
}

/** Mounts the real login route options (search validation and page) under a gate like the app's root. */
async function renderLogin(initialPath = "/login") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rootRoute = createRootRoute({
    component: () => (
      <QueryClientProvider client={queryClient}>
        <SearchProbe />
        <AuthGate />
      </QueryClientProvider>
    ),
  });
  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/login",
    validateSearch: LoginRoute.options.validateSearch,
    component: LoginRoute.options.component,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([loginRoute]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
    parseSearch,
    stringifySearch,
  });

  await router.load();
  await act(async () => {
    render(<RouterProvider router={router} />);
  });
}

function SearchProbe() {
  const href = useLocation({ select: (location) => location.href });

  return <p data-testid="href">{href}</p>;
}

async function signUp() {
  const user = userEvent.setup();

  await user.type(screen.getByLabelText("Name"), "Alice");
  await user.type(screen.getByLabelText("Email"), "alice@example.test");
  await user.type(screen.getByLabelText("Password"), "password-1");
  await user.click(screen.getByRole("button", { name: "Create account" }));
}

async function signIn() {
  const user = userEvent.setup();

  await user.type(screen.getByLabelText("Email"), "alice@example.test");
  await user.type(screen.getByLabelText("Password"), "password-1");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
}

describe("Login page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    authMock.store.isLoading = false;
    authMock.login.mockResolvedValue(undefined);
    authMock.register.mockResolvedValue(undefined);
  });

  it("should tell a new user to check their email on the sign-in form after sign-up", async () => {
    await renderLogin("/login?mode=register");
    await signUp();

    const notice = await screen.findByRole("status");

    expect(authMock.register).toHaveBeenCalledWith("Alice", "alice@example.test", "password-1");
    expect(notice).toHaveTextContent("Check your email");
    expect(notice).toHaveTextContent("Please check your email to verify your account.");
    expect(screen.getByRole("heading", { level: 1, name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
    expect(screen.getByTestId("href")).toHaveTextContent("/login?notice=check-email");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("should show the reason and no notice when sign-up fails", async () => {
    authMock.register.mockRejectedValue(new Error("Password too short"));

    await renderLogin("/login?mode=register");
    await signUp();

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Authentication error", {
        description: "Password too short",
      }),
    );
    expect(await screen.findByRole("heading", { level: 1, name: "Create account" })).toBeVisible();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByTestId("href")).toHaveTextContent("/login?mode=register");
  });

  it("should say a new verification link was sent when an unverified user signs in", async () => {
    authMock.login.mockRejectedValue(new EmailNotVerifiedError());

    await renderLogin();
    await signIn();

    const notice = await screen.findByRole("status");

    expect(authMock.login).toHaveBeenCalledWith("alice@example.test", "password-1");
    expect(notice).toHaveTextContent("Verify your email to sign in");
    expect(notice).toHaveTextContent(
      "Your email isn't verified yet. We sent you a new verification link.",
    );
    expect(screen.getByRole("heading", { level: 1, name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByTestId("href")).toHaveTextContent("/login?notice=verify-email");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("should show the usual error toast and no notice for any other sign-in failure", async () => {
    authMock.login.mockRejectedValue(new Error("Invalid email or password"));

    await renderLogin();
    await signIn();

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Authentication error", {
        description: "Invalid email or password",
      }),
    );
    expect(await screen.findByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("should email a sign-in link from the sign-in form and say the same thing for any address", async () => {
    const user = userEvent.setup();

    authMock.actions.sendSignInLink.mockResolvedValue(undefined);

    await renderLogin();
    await user.click(screen.getByRole("button", { name: "Email me a sign-in link" }));

    expect(screen.getByRole("heading", { level: 1, name: "Sign in with a link" })).toBeVisible();
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Email"), "alice@example.test");
    await user.click(screen.getByRole("button", { name: "Email me a sign-in link" }));

    expect(await screen.findByText("Check your email")).toBeVisible();
    expect(screen.getByText(/If alice@example\.test has an account/)).toBeVisible();
    expect(authMock.actions.sendSignInLink).toHaveBeenCalledWith("alice@example.test");
  });

  it("should ignore a notice name it does not know", async () => {
    await renderLogin("/login?notice=constructor");

    expect(screen.getByRole("heading", { level: 1, name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
