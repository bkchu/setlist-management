import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TeamSection } from "@/components/organization/team-section";
import {
  cancelInviteFn,
  createOrResetShareLinkFn,
  getShareLinkFn,
  inviteByEmailFn,
  resendInviteFn,
} from "@/server/functions/invites";
import { listTeamFn, removeMemberFn } from "@/server/functions/team";
import type { Team } from "@/server/services/team";

const mocks = vi.hoisted(() => ({ role: "owner" as "owner" | "member" }));

vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    user: {
      id: "user-1",
      email: "brandon@example.com",
      organizationId: "org-1",
      organizations: [
        { organizationId: "org-1", organizationName: "NCTC Dallas", role: mocks.role },
      ],
    },
  }),
}));

vi.mock("@/server/functions/invites", () => ({
  cancelInviteFn: vi.fn(),
  createOrResetShareLinkFn: vi.fn(),
  disableShareLinkFn: vi.fn(),
  getShareLinkFn: vi.fn(),
  inviteByEmailFn: vi.fn(),
  resendInviteFn: vi.fn(),
}));

vi.mock("@/server/functions/team", () => ({ listTeamFn: vi.fn(), removeMemberFn: vi.fn() }));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const TEAM: Team = {
  members: [
    {
      userId: "user-1",
      name: "Brandon",
      email: "brandon@example.com",
      role: "owner",
      joinedAt: "2026-01-05T12:00:00.000Z",
    },
    {
      userId: "user-2",
      name: "Priya Shah",
      email: "priya@example.com",
      role: "member",
      joinedAt: "2026-03-09T12:00:00.000Z",
    },
  ],
  pendingInvites: [
    {
      kind: "email",
      id: "invite-1",
      organizationId: "org-1",
      email: "marcus@example.com",
      name: null,
      sentAt: "2026-12-10T12:00:00.000Z",
      expiresAt: "2099-12-24T12:00:00.000Z",
    },
  ],
};

function renderSection() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  render(
    <QueryClientProvider client={queryClient}>
      <TeamSection />
    </QueryClientProvider>,
  );
}

function rowFor(text: string): HTMLElement {
  return screen.getByText(text).closest("li") as HTMLElement;
}

describe("Team section", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.role = "owner";
    vi.mocked(listTeamFn).mockResolvedValue(TEAM);
    vi.mocked(getShareLinkFn).mockResolvedValue(null);
  });

  it("should send several addresses at once and say what happened to each", async () => {
    const user = userEvent.setup();

    vi.mocked(inviteByEmailFn).mockResolvedValue([
      { email: "amy@example.com", outcome: "sent" },
      { email: "priya@example.com", outcome: "already_member" },
      { email: "nope", outcome: "invalid" },
    ]);

    renderSection();

    await user.type(
      screen.getByLabelText("Invite by email"),
      "amy@example.com, priya@example.com{enter}nope",
    );
    await user.click(screen.getByRole("button", { name: "Send invites" }));

    expect(await screen.findByText("Invite sent")).toBeVisible();
    expect(inviteByEmailFn).toHaveBeenCalledWith({
      data: { organizationId: "org-1", emails: ["amy@example.com", "priya@example.com", "nope"] },
    });
    expect(within(rowFor("Already on the team")).getByText("priya@example.com")).toBeVisible();
    expect(screen.getByText("Not a valid email address")).toBeVisible();
    expect(screen.getByLabelText("Invite by email")).toHaveValue("nope");
  });

  it("should let the owner remove another member after confirming, and never themselves", async () => {
    const user = userEvent.setup();

    vi.mocked(removeMemberFn).mockResolvedValue(undefined);

    renderSection();

    const ownRow = await waitFor(() => rowFor("brandon@example.com"));

    expect(within(ownRow).getByText("Owner")).toBeVisible();
    expect(within(ownRow).queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();

    await user.click(within(rowFor("priya@example.com")).getByRole("button", { name: "Remove" }));

    expect(removeMemberFn).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "Remove Priya Shah?" })).toBeVisible();

    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Remove" }),
    );

    expect(removeMemberFn).toHaveBeenCalledWith({
      data: { organizationId: "org-1", userId: "user-2" },
    });
  });

  it("should let the owner resend or cancel an invite that is still waiting", async () => {
    const user = userEvent.setup();

    vi.mocked(resendInviteFn).mockResolvedValue(undefined);
    vi.mocked(cancelInviteFn).mockResolvedValue(undefined);

    renderSection();

    const pendingRow = await waitFor(() => rowFor("marcus@example.com"));

    await user.click(within(pendingRow).getByRole("button", { name: "Resend" }));
    await waitFor(() =>
      expect(resendInviteFn).toHaveBeenCalledWith({ data: { inviteId: "invite-1" } }),
    );
    await user.click(within(rowFor("marcus@example.com")).getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(cancelInviteFn).toHaveBeenCalledWith({ data: { inviteId: "invite-1" } }),
    );
  });

  it("should create the share link, show it for copying and ask before resetting it", async () => {
    const user = userEvent.setup();
    const link = {
      kind: "link" as const,
      id: "link-1",
      organizationId: "org-1",
      createdBy: "user-1",
      createdAt: "2026-12-10T12:00:00.000Z",
    };

    vi.mocked(createOrResetShareLinkFn)
      .mockResolvedValueOnce({ ...link, token: "first-token" })
      .mockResolvedValueOnce({ ...link, token: "second-token" });

    renderSection();

    await user.click(await screen.findByRole("button", { name: "Create share link" }));

    expect(await screen.findByLabelText("Share link")).toHaveValue(
      `${window.location.origin}/join/first-token`,
    );

    await user.click(screen.getByRole("button", { name: "Reset" }));

    expect(createOrResetShareLinkFn).toHaveBeenCalledTimes(1);

    await user.click(
      within(screen.getByRole("alertdialog", { name: "Reset the share link?" })).getByRole(
        "button",
        { name: "Reset link" },
      ),
    );

    await waitFor(() =>
      expect(screen.getByLabelText("Share link")).toHaveValue(
        `${window.location.origin}/join/second-token`,
      ),
    );
  });

  it("should show a member who is not an owner the member list and nothing to change", async () => {
    mocks.role = "member";
    vi.mocked(listTeamFn).mockResolvedValue({ ...TEAM, pendingInvites: [] });

    renderSection();

    expect(await screen.findByText("priya@example.com")).toBeVisible();
    expect(screen.getByText("brandon@example.com")).toBeVisible();
    expect(screen.queryByLabelText("Invite by email")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(getShareLinkFn).not.toHaveBeenCalled();
  });
});
