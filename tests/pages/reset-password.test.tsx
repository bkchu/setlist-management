import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { parseSearch, stringifySearch } from "@/lib/search-params";
import { Route as ResetPasswordRoute } from "@/routes/reset-password";
import { LocationProbe } from "../location-probe";

const updatePassword = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({ updatePassword, isLoading: false }),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

window.scrollTo = () => {};

/** Mounts the real route options (search validation and page) the way the app's router does. */
async function renderResetPassword(initialPath: string) {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <LocationProbe />
        <Outlet />
      </>
    ),
  });
  const resetPasswordRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/reset-password",
    validateSearch: ResetPasswordRoute.options.validateSearch,
    component: ResetPasswordRoute.options.component,
  });
  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/login",
    component: () => <p>Login page</p>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([resetPasswordRoute, loginRoute]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
    parseSearch,
    stringifySearch,
  });

  await router.load();
  await act(async () => {
    render(<RouterProvider router={router} />);
  });
}

async function fillPasswords(password: string, confirmation: string) {
  const user = userEvent.setup();

  await user.type(screen.getByLabelText("New password"), password);
  await user.type(screen.getByLabelText("Confirm new password"), confirmation);
  await user.click(screen.getByRole("button", { name: "Update password" }));
}

describe("ResetPasswordPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updatePassword.mockResolvedValue(undefined);
  });

  it("should show the form and stay on the page when the link carries a token", async () => {
    await renderResetPassword("/reset-password?token=token-abc");

    expect(screen.getByLabelText("New password")).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/reset-password|null");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("should reset the password with the token from the link, then go to sign-in", async () => {
    await renderResetPassword("/reset-password?token=token-abc");
    await fillPasswords("new-password-1", "new-password-1");

    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/login|null"));
    expect(updatePassword).toHaveBeenCalledWith("new-password-1", "token-abc");
    expect(toast.success).toHaveBeenCalledWith("Password updated", {
      description: "Sign in with your new password.",
    });
  });

  it("should keep a token that looks like a number as the exact string from the link", async () => {
    await renderResetPassword("/reset-password?token=0012345");
    await fillPasswords("new-password-1", "new-password-1");

    await waitFor(() => expect(updatePassword).toHaveBeenCalledWith("new-password-1", "0012345"));
  });

  it("should not call the server when the two passwords differ", async () => {
    await renderResetPassword("/reset-password?token=token-abc");
    await fillPasswords("new-password-1", "new-password-2");

    expect(toast.error).toHaveBeenCalledWith("Passwords do not match");
    expect(updatePassword).not.toHaveBeenCalled();
    expect(screen.getByTestId("location")).toHaveTextContent("/reset-password|null");
  });

  it("should send a visitor without a token to sign-in with an invalid-link message", async () => {
    await renderResetPassword("/reset-password");

    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/login|null"));
    expect(toast.error).toHaveBeenCalledWith("Invalid link", {
      description: "The password reset link is invalid or expired.",
    });
    expect(updatePassword).not.toHaveBeenCalled();
  });

  it("should treat a link the auth server marked invalid the same as a missing token", async () => {
    await renderResetPassword("/reset-password?error=INVALID_TOKEN");

    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/login|null"));
    expect(toast.error).toHaveBeenCalledWith("Invalid link", {
      description: "The password reset link is invalid or expired.",
    });
  });

  it("should ignore a token that arrives together with an error", async () => {
    await renderResetPassword("/reset-password?token=token-abc&error=INVALID_TOKEN");

    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/login|null"));
    expect(updatePassword).not.toHaveBeenCalled();
  });

  it("should show the server's reason and stay on the page when the token is rejected on submit", async () => {
    updatePassword.mockRejectedValue(new Error("Invalid token"));

    await renderResetPassword("/reset-password?token=expired-token");
    await fillPasswords("new-password-1", "new-password-1");

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Error updating password", {
        description: "Invalid token",
      }),
    );
    expect(screen.getByTestId("location")).toHaveTextContent("/reset-password|null");
    expect(screen.getByRole("button", { name: "Update password" })).toBeEnabled();
  });
});
