// @vitest-environment node
import { and, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { account, invites, member, session, user } from "@/db/schema";
import { setEmailSenderForTests } from "@/server/email";
import type { OutgoingEmail } from "@/server/email";
import {
  cancelInvite,
  createOrResetShareLink,
  disableShareLink,
  getShareLink,
  inviteByEmail,
  joinWithLink,
  lookUpInvite,
  requestInviteFromLink,
  resendInvite,
} from "@/server/services/invites";
import { listSetlists } from "@/server/services/setlists";
import { listTeam, removeMember } from "@/server/services/team";
import { createTestContext, createTestUser } from "../test-db";
import type { TestContext } from "../test-db";
import { addTestMember, createActor, createTestOrganization } from "./helpers";
import type { TestOrganization } from "./helpers";

const APP_URL = "http://localhost:3000";
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

describe("invites", () => {
  let context: TestContext;
  let team: TestOrganization;
  let sentEmails: OutgoingEmail[];
  let addressCount = 0;

  function nextAddress(): string {
    addressCount += 1;

    return `invitee-${addressCount}@example.com`;
  }

  function tokenIn(email: OutgoingEmail): string {
    const link = email.text.split(/\s+/).find((word) => word.includes("/invite/"));

    return new URL(link as string).pathname.split("/").pop() as string;
  }

  /** Creating a test user sends a verification email too, so counts look at invites only. */
  function inviteEmails(): OutgoingEmail[] {
    return sentEmails.filter((email) => email.subject.includes("invited you"));
  }

  function lastToken(): string {
    return tokenIn(sentEmails[sentEmails.length - 1]);
  }

  async function invite(email: string): Promise<string> {
    await inviteByEmail(
      context.database,
      team.owner,
      { organizationId: team.organizationId, emails: [email] },
      APP_URL,
    );

    return lastToken();
  }

  function accept(body: { token: string; name?: string }): Promise<Response> {
    return context.auth.handler(
      new Request(`${APP_URL}/api/auth/invite/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: APP_URL },
        body: JSON.stringify(body),
      }),
    );
  }

  async function findUser(email: string) {
    const [row] = await context.database.select().from(user).where(eq(user.email, email));

    return row;
  }

  async function countMemberships(organizationId: string, userId: string): Promise<number> {
    const rows = await context.database
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.organizationId, organizationId), eq(member.userId, userId)));

    return rows.length;
  }

  async function shareLinkToken(): Promise<string> {
    const link = await createOrResetShareLink(context.database, team.owner, {
      organizationId: team.organizationId,
    });

    return link.token;
  }

  beforeAll(async () => {
    context = await createTestContext();
  });

  beforeEach(async () => {
    team = await createTestOrganization(context, "NCTC Dallas");
    sentEmails = [];
    setEmailSenderForTests(async (email) => {
      sentEmails.push(email);
    });
  });

  describe("inviting by email", () => {
    it("should email each new address a link to the invite page with a button and a 14 day notice", async () => {
      const first = nextAddress();
      const second = nextAddress();
      const results = await inviteByEmail(
        context.database,
        team.owner,
        { organizationId: team.organizationId, emails: [first, second] },
        APP_URL,
      );

      expect(results).toEqual([
        { email: first, outcome: "sent" },
        { email: second, outcome: "sent" },
      ]);
      expect(sentEmails.map((email) => email.to)).toEqual([first, second]);
      expect(sentEmails[0].subject).toBe(
        "NCTC Dallas Owner invited you to NCTC Dallas on The Sunday Setlist",
      );
      expect(sentEmails[0].text).toContain(`${APP_URL}/invite/${tokenIn(sentEmails[0])}`);
      expect(sentEmails[0].text).toContain("expires in 14 days");
      expect(sentEmails[0].html).toContain(">Join NCTC Dallas</a>");
      expect(sentEmails[0].html).toContain(`href="${APP_URL}/invite/${tokenIn(sentEmails[0])}"`);
    });

    it("should tidy the list: trim, lower-case, drop repeats, and report bad addresses and current members without emailing them", async () => {
      const fresh = nextAddress();
      const [owner] = await context.database
        .select({ email: user.email })
        .from(user)
        .where(eq(user.id, team.owner.userId));

      const results = await inviteByEmail(
        context.database,
        team.owner,
        {
          organizationId: team.organizationId,
          emails: [`  ${fresh.toUpperCase()} `, fresh, "not-an-address", owner.email],
        },
        APP_URL,
      );

      expect(results).toEqual([
        { email: fresh, outcome: "sent" },
        { email: "not-an-address", outcome: "invalid" },
        { email: owner.email, outcome: "already_member" },
      ]);
      expect(sentEmails.map((email) => email.to)).toEqual([fresh]);
    });

    it("should keep one pending invite when someone is invited twice, and only the newest link works", async () => {
      const email = nextAddress();
      const firstToken = await invite(email);
      const secondToken = await invite(email);
      const listed = await listTeam(context.database, team.owner, {
        organizationId: team.organizationId,
      });

      expect(listed.pendingInvites.map((pending) => pending.email)).toEqual([email]);
      expect(await lookUpInvite(context.database, { token: firstToken })).toEqual({
        status: "not_found",
      });
      expect(await lookUpInvite(context.database, { token: secondToken })).toMatchObject({
        status: "ready",
      });
    });

    it("should report an address whose email could not be sent and still list it as pending", async () => {
      const email = nextAddress();

      setEmailSenderForTests(async () => {
        throw new Error("mail provider is down");
      });

      const results = await inviteByEmail(
        context.database,
        team.owner,
        { organizationId: team.organizationId, emails: [email] },
        APP_URL,
      );
      const listed = await listTeam(context.database, team.owner, {
        organizationId: team.organizationId,
      });

      expect(results).toEqual([{ email, outcome: "failed" }]);
      expect(listed.pendingInvites.map((pending) => pending.email)).toEqual([email]);
    });

    it("should send a pending invite again with a new link that replaces the old one", async () => {
      const email = nextAddress();
      const firstToken = await invite(email);
      const listed = await listTeam(context.database, team.owner, {
        organizationId: team.organizationId,
      });

      await resendInvite(
        context.database,
        team.owner,
        { inviteId: listed.pendingInvites[0].id },
        APP_URL,
      );

      expect(sentEmails.map((sent) => sent.to)).toEqual([email, email]);
      expect(lastToken()).not.toBe(firstToken);
      expect(await lookUpInvite(context.database, { token: firstToken })).toEqual({
        status: "not_found",
      });
    });

    it("should stop a cancelled invite from working", async () => {
      const token = await invite(nextAddress());
      const listed = await listTeam(context.database, team.owner, {
        organizationId: team.organizationId,
      });

      await cancelInvite(context.database, team.owner, { inviteId: listed.pendingInvites[0].id });

      const response = await accept({ token, name: "Late" });

      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ code: "INVITE_NOT_FOUND" });
    });
  });

  describe("opening an invite", () => {
    it("should show who invited the visitor with the address masked, and ask for a name only when there is no account yet", async () => {
      const newcomer = nextAddress();
      const known = await createTestUser(context.auth, nextAddress(), "Known Person");
      const newcomerToken = await invite(newcomer);
      const knownToken = await invite(known.email);

      expect(await lookUpInvite(context.database, { token: newcomerToken })).toEqual({
        status: "ready",
        kind: "email",
        organizationName: "NCTC Dallas",
        inviterName: "NCTC Dallas Owner",
        maskedEmail: "i•••@example.com",
        needsName: true,
      });
      expect(await lookUpInvite(context.database, { token: knownToken })).toMatchObject({
        status: "ready",
        needsName: false,
      });
    });

    it("should leave the invite usable however many times it is looked up", async () => {
      const token = await invite(nextAddress());

      await lookUpInvite(context.database, { token });
      await lookUpInvite(context.database, { token });

      expect((await accept({ token, name: "Opened Twice" })).status).toBe(200);
    });

    it("should refuse to accept on a GET request", async () => {
      const email = nextAddress();
      const token = await invite(email);
      const response = await context.auth.handler(
        new Request(`${APP_URL}/api/auth/invite/accept?token=${token}`),
      );

      expect(response.status).toBe(404);
      expect(await findUser(email)).toBeUndefined();
      expect(await lookUpInvite(context.database, { token })).toMatchObject({ status: "ready" });
    });
  });

  describe("accepting an email invite", () => {
    it("should create a verified user, make them a member and sign them in with one request", async () => {
      const email = nextAddress();
      const token = await invite(email);
      const response = await accept({ token, name: "Priya Shah" });
      const body = await response.json();
      const created = await findUser(email);
      const sessions = await context.database
        .select({ id: session.id })
        .from(session)
        .where(eq(session.userId, created.id));

      expect(response.status).toBe(200);
      expect(body).toEqual({ organizationId: team.organizationId, userId: created.id });
      expect(created).toMatchObject({ name: "Priya Shah", emailVerified: true });
      expect(await countMemberships(team.organizationId, created.id)).toBe(1);
      expect(response.headers.get("set-cookie")).toContain("session_token=");
      expect(sessions).toHaveLength(1);

      const signedIn = await context.auth.api.getSession({
        headers: new Headers({
          cookie: (response.headers.get("set-cookie") as string).split(";")[0],
        }),
      });

      expect(signedIn?.user.email).toBe(email);
    });

    it("should let the new member read the organization's data straight away", async () => {
      const email = nextAddress();
      const response = await accept({ token: await invite(email), name: "Reader" });
      const { userId } = await response.json();

      await expect(
        listSetlists(context.database, { userId }, { organizationId: team.organizationId }),
      ).resolves.toEqual([]);
    });

    it("should require a name from someone new and spend nothing when it is missing", async () => {
      const email = nextAddress();
      const token = await invite(email);
      const response = await accept({ token });

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: "NAME_REQUIRED" });
      expect(await findUser(email)).toBeUndefined();
      expect((await accept({ token, name: "Second Try" })).status).toBe(200);
    });

    it("should keep an existing user's name and add them to the organization", async () => {
      const existing = await createTestUser(context.auth, nextAddress(), "Original Name");
      const response = await accept({ token: await invite(existing.email), name: "Someone Else" });

      expect(response.status).toBe(200);
      expect((await response.json()).userId).toBe(existing.id);
      expect((await findUser(existing.email)).name).toBe("Original Name");
      expect(await countMemberships(team.organizationId, existing.id)).toBe(1);
    });

    it("should verify an unverified account and drop the password set before the mailbox was proven", async () => {
      const email = nextAddress();

      await context.auth.api.signUpEmail({
        body: { email, name: "Not Yet Verified", password: "set-by-anyone" },
      });

      const response = await accept({ token: await invite(email) });
      const promoted = await findUser(email);
      const accounts = await context.database
        .select({ id: account.id })
        .from(account)
        .where(eq(account.userId, promoted.id));

      expect(response.status).toBe(200);
      expect(promoted).toMatchObject({ name: "Not Yet Verified", emailVerified: true });
      expect(accounts).toEqual([]);
    });

    it("should refuse a spent invite and tell it apart from an unknown or expired one", async () => {
      const spentToken = await invite(nextAddress());
      const expiredEmail = nextAddress();
      const expiredToken = await invite(expiredEmail);

      await accept({ token: spentToken, name: "First" });
      await context.database
        .update(invites)
        .set({ expiresAt: new Date(Date.now() - HOUR) })
        .where(eq(invites.email, expiredEmail));

      const spent = await accept({ token: spentToken, name: "Second" });
      const expired = await accept({ token: expiredToken, name: "Too Late" });
      const unknown = await accept({ token: "no-such-token", name: "Nobody" });

      expect([spent.status, (await spent.json()).code]).toEqual([409, "INVITE_ALREADY_ACCEPTED"]);
      expect([expired.status, (await expired.json()).code]).toEqual([410, "INVITE_EXPIRED"]);
      expect([unknown.status, (await unknown.json()).code]).toEqual([404, "INVITE_NOT_FOUND"]);
      expect(spent.headers.get("set-cookie")).toBeNull();
      expect(await findUser(expiredEmail)).toBeUndefined();
      expect(await lookUpInvite(context.database, { token: spentToken })).toEqual({
        status: "accepted",
      });
      expect(await lookUpInvite(context.database, { token: expiredToken })).toEqual({
        status: "expired",
      });
      expect(await lookUpInvite(context.database, { token: "no-such-token" })).toEqual({
        status: "not_found",
      });
    });

    it("should make one user and one membership when the same invite is accepted twice at once", async () => {
      const email = nextAddress();
      const token = await invite(email);
      const responses = await Promise.all([
        accept({ token, name: "Double Tap" }),
        accept({ token, name: "Double Tap" }),
      ]);
      const users = await context.database
        .select({ id: user.id })
        .from(user)
        .where(eq(user.email, email));

      expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
      expect(users).toHaveLength(1);
      expect(await countMemberships(team.organizationId, users[0].id)).toBe(1);
    });

    it("should sign in someone who is already a member without adding them twice", async () => {
      const email = nextAddress();

      await accept({ token: await invite(email), name: "Already Here" });

      const joined = await findUser(email);

      await requestInviteFromLink(
        context.database,
        { token: await shareLinkToken(), name: "Already Here", email },
        APP_URL,
      );

      const response = await accept({ token: lastToken() });

      expect(response.status).toBe(200);
      expect(response.headers.get("set-cookie")).toContain("session_token=");
      expect(await countMemberships(team.organizationId, joined.id)).toBe(1);
    });
  });

  describe("who may manage the team", () => {
    it("should let only the owner invite, resend, cancel and manage the share link", async () => {
      const plainMember = await addTestMember(context, team.organizationId);
      const outsider = await createActor(context);
      const organizationInput = { organizationId: team.organizationId };

      await invite(nextAddress());

      const [pending] = (await listTeam(context.database, team.owner, organizationInput))
        .pendingInvites;

      for (const actor of [plainMember, outsider]) {
        await expect(
          inviteByEmail(
            context.database,
            actor,
            { ...organizationInput, emails: [nextAddress()] },
            APP_URL,
          ),
        ).rejects.toMatchObject({ code: "forbidden" });
        await expect(
          createOrResetShareLink(context.database, actor, organizationInput),
        ).rejects.toMatchObject({ code: "forbidden" });
        await expect(
          getShareLink(context.database, actor, organizationInput),
        ).rejects.toMatchObject({ code: "forbidden" });
        await expect(
          disableShareLink(context.database, actor, organizationInput),
        ).rejects.toMatchObject({ code: "forbidden" });
      }

      await expect(
        resendInvite(context.database, plainMember, { inviteId: pending.id }, APP_URL),
      ).rejects.toMatchObject({ code: "forbidden" });
      await expect(
        cancelInvite(context.database, plainMember, { inviteId: pending.id }),
      ).rejects.toMatchObject({ code: "forbidden" });
      await expect(
        cancelInvite(context.database, outsider, { inviteId: pending.id }),
      ).rejects.toMatchObject({ code: "not_found" });
      expect(inviteEmails()).toHaveLength(1);
    });

    it("should show every member the member list but pending invites only to the owner", async () => {
      const plainMember = await addTestMember(context, team.organizationId);
      const pendingEmail = nextAddress();

      await invite(pendingEmail);

      const forOwner = await listTeam(context.database, team.owner, {
        organizationId: team.organizationId,
      });
      const forMember = await listTeam(context.database, plainMember, {
        organizationId: team.organizationId,
      });

      expect(forOwner.members.map((teamMember) => [teamMember.name, teamMember.role])).toEqual([
        ["NCTC Dallas Owner", "owner"],
        ["Test member", "member"],
      ]);
      expect(forOwner.pendingInvites.map((pending) => pending.email)).toEqual([pendingEmail]);
      expect(forMember.members).toEqual(forOwner.members);
      expect(forMember.pendingInvites).toEqual([]);
      await expect(
        listTeam(context.database, await createActor(context), {
          organizationId: team.organizationId,
        }),
      ).rejects.toMatchObject({ code: "forbidden" });
    });

    it("should cut a removed member off on their next request", async () => {
      const leaving = await addTestMember(context, team.organizationId);
      const organizationInput = { organizationId: team.organizationId };

      await expect(listSetlists(context.database, leaving, organizationInput)).resolves.toEqual([]);

      await removeMember(context.database, team.owner, {
        ...organizationInput,
        userId: leaving.userId,
      });

      await expect(
        listSetlists(context.database, leaving, organizationInput),
      ).rejects.toMatchObject({ code: "forbidden" });
      await expect(listTeam(context.database, leaving, organizationInput)).rejects.toMatchObject({
        code: "forbidden",
      });
      expect(
        (await listTeam(context.database, team.owner, organizationInput)).members,
      ).toHaveLength(1);
    });

    it("should let only the owner remove a member, and never themselves", async () => {
      const plainMember = await addTestMember(context, team.organizationId);
      const other = await addTestMember(context, team.organizationId);
      const organizationInput = { organizationId: team.organizationId };

      await expect(
        removeMember(context.database, plainMember, { ...organizationInput, userId: other.userId }),
      ).rejects.toMatchObject({ code: "forbidden" });
      await expect(
        removeMember(context.database, team.owner, {
          ...organizationInput,
          userId: team.owner.userId,
        }),
      ).rejects.toMatchObject({ code: "invalid" });
      await expect(
        removeMember(context.database, team.owner, {
          ...organizationInput,
          userId: (await createActor(context)).userId,
        }),
      ).rejects.toMatchObject({ code: "not_found" });
      expect(
        (await listTeam(context.database, team.owner, organizationInput)).members,
      ).toHaveLength(3);
    });
  });

  describe("the share link", () => {
    it("should keep one link per organization: a reset replaces it and turning it off ends it", async () => {
      const organizationInput = { organizationId: team.organizationId };

      expect(await getShareLink(context.database, team.owner, organizationInput)).toBeNull();

      const first = await createOrResetShareLink(context.database, team.owner, organizationInput);
      const second = await createOrResetShareLink(context.database, team.owner, organizationInput);

      expect(second.token).not.toBe(first.token);
      expect((await getShareLink(context.database, team.owner, organizationInput))?.token).toBe(
        second.token,
      );
      expect(await lookUpInvite(context.database, { token: first.token })).toEqual({
        status: "not_found",
      });
      expect(await lookUpInvite(context.database, { token: second.token })).toEqual({
        status: "ready",
        kind: "link",
        organizationName: "NCTC Dallas",
        inviterName: "NCTC Dallas Owner",
      });

      await disableShareLink(context.database, team.owner, organizationInput);

      expect(await getShareLink(context.database, team.owner, organizationInput)).toBeNull();
      expect(await lookUpInvite(context.database, { token: second.token })).toEqual({
        status: "not_found",
      });
    });

    it("should still work two weeks after it was made", async () => {
      const token = await shareLinkToken();

      await context.database
        .update(invites)
        .set({ createdAt: new Date(Date.now() - 30 * DAY) })
        .where(eq(invites.token, token));

      expect(await lookUpInvite(context.database, { token })).toMatchObject({ status: "ready" });
    });

    it("should add a signed-in user as a member once, however often they join", async () => {
      const token = await shareLinkToken();
      const visitor = await createActor(context);
      const first = await joinWithLink(context.database, visitor, { token });
      const [second, third] = await Promise.all([
        joinWithLink(context.database, visitor, { token }),
        joinWithLink(context.database, visitor, { token }),
      ]);

      expect(first).toEqual({
        organizationId: team.organizationId,
        organizationName: "NCTC Dallas",
        alreadyMember: false,
      });
      expect([second.alreadyMember, third.alreadyMember]).toEqual([true, true]);
      expect(await countMemberships(team.organizationId, visitor.userId)).toBe(1);
      expect(
        (await listTeam(context.database, visitor, { organizationId: team.organizationId }))
          .members,
      ).toHaveLength(2);
    });

    it("should refuse to join without a session or with a link that is off", async () => {
      const token = await shareLinkToken();

      await expect(joinWithLink(context.database, { userId: "" }, { token })).rejects.toMatchObject(
        { code: "unauthorized" },
      );
      await expect(
        joinWithLink(context.database, await createActor(context), { token: "no-such-link" }),
      ).rejects.toMatchObject({ code: "not_found" });
    });

    it("should email a signed-out visitor an invite that needs no name and joins them in one request", async () => {
      const email = nextAddress();

      await requestInviteFromLink(
        context.database,
        { token: await shareLinkToken(), name: "  Marcus Lee ", email: ` ${email.toUpperCase()}` },
        APP_URL,
      );

      expect(sentEmails.map((sent) => sent.to)).toEqual([email]);
      expect(await lookUpInvite(context.database, { token: lastToken() })).toMatchObject({
        status: "ready",
        kind: "email",
        needsName: false,
      });

      const response = await accept({ token: lastToken() });

      expect(response.status).toBe(200);
      expect(await findUser(email)).toMatchObject({ name: "Marcus Lee", emailVerified: true });
    });

    it("should answer and email the same way for a stranger, an account holder and a current member", async () => {
      const token = await shareLinkToken();
      const stranger = nextAddress();
      const accountHolder = await createTestUser(context.auth, nextAddress());
      const [owner] = await context.database
        .select({ email: user.email })
        .from(user)
        .where(eq(user.id, team.owner.userId));
      const answers = [];

      for (const email of [stranger, accountHolder.email, owner.email]) {
        answers.push(
          await requestInviteFromLink(context.database, { token, name: "Asker", email }, APP_URL),
        );
      }

      expect(answers).toEqual([undefined, undefined, undefined]);
      expect(inviteEmails().map((sent) => [sent.to, sent.subject])).toEqual(
        [stranger, accountHolder.email, owner.email].map((email) => [
          email,
          "NCTC Dallas Owner invited you to NCTC Dallas on The Sunday Setlist",
        ]),
      );
      expect(
        (
          await listTeam(context.database, team.owner, { organizationId: team.organizationId })
        ).pendingInvites.map((pending) => pending.email),
      ).toEqual([stranger, accountHolder.email]);
    });

    it("should not email the same address again within five minutes", async () => {
      const token = await shareLinkToken();
      const email = nextAddress();

      await requestInviteFromLink(context.database, { token, name: "Eager", email }, APP_URL);

      const firstToken = lastToken();

      await requestInviteFromLink(context.database, { token, name: "Eager", email }, APP_URL);

      expect(sentEmails).toHaveLength(1);
      expect(await lookUpInvite(context.database, { token: firstToken })).toMatchObject({
        status: "ready",
      });
    });

    it("should stop sending after 20 invites from one link in an hour, and start again once the hour has passed", async () => {
      const token = await shareLinkToken();

      for (let sent = 0; sent < 20; sent += 1) {
        await requestInviteFromLink(
          context.database,
          { token, name: "Crowd", email: nextAddress() },
          APP_URL,
        );
      }

      await expect(
        requestInviteFromLink(
          context.database,
          { token, name: "One Too Many", email: nextAddress() },
          APP_URL,
        ),
      ).rejects.toMatchObject({ code: "conflict" });
      expect(sentEmails).toHaveLength(20);

      await context.database
        .update(invites)
        .set({ sentAt: new Date(Date.now() - 2 * HOUR) })
        .where(and(eq(invites.organizationId, team.organizationId), eq(invites.kind, "email")));
      await requestInviteFromLink(
        context.database,
        { token, name: "Next Hour", email: nextAddress() },
        APP_URL,
      );

      expect(sentEmails).toHaveLength(21);
    });

    it("should refuse a request with a bad address, no name, or a link that is off", async () => {
      const token = await shareLinkToken();

      await expect(
        requestInviteFromLink(
          context.database,
          { token, name: "Typo", email: "missing-at-sign" },
          APP_URL,
        ),
      ).rejects.toMatchObject({ code: "invalid" });
      await expect(
        requestInviteFromLink(
          context.database,
          { token, name: " ", email: nextAddress() },
          APP_URL,
        ),
      ).rejects.toMatchObject({ code: "invalid" });
      await expect(
        requestInviteFromLink(
          context.database,
          { token: "no-such-link", name: "Lost", email: nextAddress() },
          APP_URL,
        ),
      ).rejects.toMatchObject({ code: "not_found" });
      expect(sentEmails).toEqual([]);
    });
  });
});
