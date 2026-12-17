import type { ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { InvitePage } from "@/pages/invite";
import { JoinLinkPage } from "@/pages/join-link";
import { SignInLinkPage } from "@/pages/sign-in-link";
import {
  joinWithLinkFn,
  lookUpInviteFn,
  requestInviteFromLinkFn,
} from "@/server/functions/invites";
import type { InviteLookup } from "@/server/services/invites";
import { LocationProbe } from "../location-probe";
import { renderWithRouter } from "../render-with-router";

const mocks = vi.hoisted(() => ({
  user: null as { id: string; email: string } | null,
  google: false,
  acceptFetch: vi.fn(),
  showOrganization: vi.fn(),
  sendSignInLink: vi.fn(),
  signInWithLink: vi.fn(),
  signInWithProvider: vi.fn(),
}));

vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    user: mocks.user,
    showOrganization: mocks.showOrganization,
    sendSignInLink: mocks.sendSignInLink,
    signInWithLink: mocks.signInWithLink,
    signInWithProvider: mocks.signInWithProvider,
  }),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: { $fetch: mocks.acceptFetch },
}));

vi.mock("@/server/functions/invites", () => ({
  lookUpInviteFn: vi.fn(),
  joinWithLinkFn: vi.fn(),
  requestInviteFromLinkFn: vi.fn(),
}));

vi.mock("@/server/functions/auth-providers", () => ({
  getAuthProvidersFn: vi.fn(async () => ({
    google: mocks.google,
    github: false,
  })),
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const lookUpMock = vi.mocked(lookUpInviteFn);
const joinMock = vi.mocked(joinWithLinkFn);
const requestMock = vi.mocked(requestInviteFromLinkFn);

const EMAIL_INVITE: InviteLookup = {
  status: "ready",
  kind: "email",
  organizationName: "NCTC Dallas",
  inviterName: "Brandon",
  maskedEmail: "p•••@gmail.com",
  needsName: true,
};
const SHARE_LINK: InviteLookup = {
  status: "ready",
  kind: "link",
  organizationName: "NCTC Dallas",
  inviterName: "Brandon",
};

async function renderPage(page: ReactElement, initialPath: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  await renderWithRouter(
    <QueryClientProvider client={queryClient}>
      <LocationProbe />
      {page}
    </QueryClientProvider>,
    { initialPath },
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  vi.clearAllMocks();
  mocks.user = null;
  mocks.google = false;
  mocks.showOrganization.mockResolvedValue(undefined);
  mocks.sendSignInLink.mockResolvedValue(undefined);
});

describe("Invite page", () => {
  it("should let a new person type their name, tap once and land in the team", async () => {
    const user = userEvent.setup();

    lookUpMock.mockResolvedValue(EMAIL_INVITE);
    mocks.acceptFetch.mockResolvedValue({
      data: { organizationId: "org-1", userId: "user-1" },
      error: null,
    });

    await renderPage(<InvitePage token="secret" />, "/invite/secret");

    expect(
      await screen.findByRole("heading", { name: "Join NCTC Dallas" }),
    ).toBeVisible();
    expect(screen.getByText("Brandon invited you")).toBeVisible();
    expect(screen.getByText(/p•••@gmail\.com/)).toBeVisible();

    await user.type(screen.getByLabelText("Your name"), "Priya Shah");
    await user.click(screen.getByRole("button", { name: "Join NCTC Dallas" }));

    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent(/^\/\|null$/),
    );
    expect(mocks.acceptFetch).toHaveBeenCalledWith("/invite/accept", {
      method: "POST",
      body: { token: "secret", name: "Priya Shah" },
    });
    expect(mocks.showOrganization).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: "org-1", userId: "user-1" }),
    );
    expect(toast.success).toHaveBeenCalledWith("You joined NCTC Dallas");
  });

  it("should not ask someone with an account for a name, and only accept when they tap", async () => {
    lookUpMock.mockResolvedValue({ ...EMAIL_INVITE, needsName: false });

    await renderPage(<InvitePage token="secret" />, "/invite/secret");

    expect(
      await screen.findByRole("button", { name: "Join NCTC Dallas" }),
    ).toBeVisible();
    expect(screen.queryByLabelText("Your name")).not.toBeInTheDocument();
    expect(mocks.acceptFetch).not.toHaveBeenCalled();
  });

  it("should show the refusal and look the invite up again when it was used in the meantime", async () => {
    const user = userEvent.setup();

    lookUpMock.mockResolvedValueOnce({ ...EMAIL_INVITE, needsName: false });
    lookUpMock.mockResolvedValue({ status: "accepted" });
    mocks.acceptFetch.mockResolvedValue({
      data: null,
      error: {
        code: "INVITE_ALREADY_ACCEPTED",
        message: "This invite has already been used",
      },
    });

    await renderPage(<InvitePage token="secret" />, "/invite/secret");
    await user.click(
      await screen.findByRole("button", { name: "Join NCTC Dallas" }),
    );

    expect(
      await screen.findByRole("heading", { name: "You've already joined" }),
    ).toBeVisible();
    expect(mocks.showOrganization).not.toHaveBeenCalled();
  });

  it("should offer a sign-in link to someone whose invite is already used", async () => {
    const user = userEvent.setup();

    lookUpMock.mockResolvedValue({ status: "accepted" });

    await renderPage(<InvitePage token="secret" />, "/invite/secret");

    expect(
      await screen.findByRole("heading", { name: "You've already joined" }),
    ).toBeVisible();

    await user.type(screen.getByLabelText("Email"), "priya@gmail.com");
    await user.click(
      screen.getByRole("button", { name: "Email me a sign-in link" }),
    );

    expect(await screen.findByText("Check your email")).toBeVisible();
    expect(
      screen.getByText(/If priya@gmail\.com has an account/),
    ).toBeVisible();
    expect(mocks.sendSignInLink).toHaveBeenCalledWith("priya@gmail.com");
  });

  it.each([
    [{ status: "expired" } as const, "This invite has expired"],
    [{ status: "not_found" } as const, "This invite isn't active"],
    [SHARE_LINK, "This invite isn't active"],
  ])(
    "should say to ask for a new invite when the lookup answers %o",
    async (lookup, heading) => {
      lookUpMock.mockResolvedValue(lookup);

      await renderPage(<InvitePage token="secret" />, "/invite/secret");

      expect(
        await screen.findByRole("heading", { name: heading }),
      ).toBeVisible();
      expect(
        screen.getByText("Ask the person who invited you for a new invite."),
      ).toBeVisible();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    },
  );
});

describe("Share link page", () => {
  it("should take a signed-out visitor's name and email and tell them to check their inbox", async () => {
    const user = userEvent.setup();

    lookUpMock.mockResolvedValue(SHARE_LINK);
    requestMock.mockResolvedValue(undefined);

    await renderPage(<JoinLinkPage token="team-link" />, "/join/team-link");

    expect(
      await screen.findByRole("heading", { name: "Join NCTC Dallas" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Continue with Google" }),
    ).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Your name"), "Marcus Lee");
    await user.type(screen.getByLabelText("Email"), "marcus@example.com");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(
      await screen.findByRole("heading", { name: "Check your email" }),
    ).toBeVisible();
    expect(
      screen.getByText(/We sent a link to marcus@example\.com/),
    ).toBeVisible();
    expect(requestMock).toHaveBeenCalledWith({
      data: {
        token: "team-link",
        name: "Marcus Lee",
        email: "marcus@example.com",
      },
    });
  });

  it("should offer Google when it is set up and come back to this page to finish joining", async () => {
    const user = userEvent.setup();

    mocks.google = true;
    lookUpMock.mockResolvedValue(SHARE_LINK);

    await renderPage(<JoinLinkPage token="team-link" />, "/join/team-link");
    await user.click(
      await screen.findByRole("button", { name: "Continue with Google" }),
    );

    expect(mocks.signInWithProvider).toHaveBeenCalledWith(
      "google",
      "/join/team-link",
    );
    expect(window.sessionStorage.getItem("join-after-sign-in")).toBe(
      "team-link",
    );
  });

  it("should join a signed-in visitor only after a tap, whatever the link's query says, and open the team", async () => {
    const user = userEvent.setup();

    mocks.user = { id: "user-7", email: "dana@example.com" };
    lookUpMock.mockResolvedValue(SHARE_LINK);
    joinMock.mockResolvedValue({
      organizationId: "org-1",
      organizationName: "NCTC Dallas",
      alreadyMember: false,
    });

    await renderPage(
      <JoinLinkPage token="team-link" />,
      "/join/team-link?auto=1",
    );

    expect(
      await screen.findByText("Signed in as dana@example.com"),
    ).toBeVisible();
    expect(joinMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Join NCTC Dallas" }));

    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent(/^\/\|null$/),
    );
    expect(joinMock).toHaveBeenCalledWith({ data: { token: "team-link" } });
    expect(mocks.showOrganization).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user-7", organizationId: "org-1" }),
    );
  });

  it("should join without a tap, once, when the visitor has just come back from Google", async () => {
    mocks.user = { id: "user-7", email: "dana@example.com" };
    lookUpMock.mockResolvedValue(SHARE_LINK);
    joinMock.mockResolvedValue({
      organizationId: "org-1",
      organizationName: "NCTC Dallas",
      alreadyMember: true,
    });

    window.sessionStorage.setItem("join-after-sign-in", "team-link");

    await renderPage(<JoinLinkPage token="team-link" />, "/join/team-link");

    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent(/^\/\|null$/),
    );
    expect(joinMock).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith("You're already on NCTC Dallas");
    expect(window.sessionStorage.getItem("join-after-sign-in")).toBeNull();
  });

  it("should say the link is off for anything that is not a live share link", async () => {
    lookUpMock.mockResolvedValue({ status: "not_found" });

    await renderPage(<JoinLinkPage token="old-link" />, "/join/old-link");

    expect(
      await screen.findByRole("heading", {
        name: "This link is no longer active",
      }),
    ).toBeVisible();
    expect(
      screen.getByText("Ask your team leader for a new invite."),
    ).toBeVisible();
  });
});

describe("Sign-in link page", () => {
  it("should sign in only when the button is tapped, then go home", async () => {
    const user = userEvent.setup();

    mocks.signInWithLink.mockResolvedValue(true);

    await renderPage(
      <SignInLinkPage token="fresh" />,
      "/login/link?token=fresh",
    );

    expect(mocks.signInWithLink).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent(/^\/\|null$/),
    );
    expect(mocks.signInWithLink).toHaveBeenCalledWith("fresh");
  });

  it("should offer a new link when this one is spent or expired", async () => {
    const user = userEvent.setup();

    mocks.signInWithLink.mockResolvedValue(false);

    await renderPage(
      <SignInLinkPage token="spent" />,
      "/login/link?token=spent",
    );
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
      await screen.findByRole("heading", {
        name: "This sign-in link has expired",
      }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Email me a sign-in link" }),
    ).toBeVisible();
    expect(screen.getByTestId("location")).toHaveTextContent("/login/link");
  });
});
