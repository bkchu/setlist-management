// @vitest-environment node
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { account, member, organization, session, user } from "@/db/schema";
import { createTestContext, createTestUser } from "../../tests/server/test-db";
import type { TestContext } from "../../tests/server/test-db";
import { verifyAnyPassword } from "./auth";
import { setEmailSenderForTests } from "./email";
import type { OutgoingEmail } from "./email";

const ORIGIN = "http://localhost:3000";

describe("auth", () => {
  let context: TestContext;
  let sentEmails: OutgoingEmail[];

  function postJson(path: string, body: Record<string, string>): Promise<Response> {
    return context.auth.handler(
      new Request(`${ORIGIN}/api/auth${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: ORIGIN },
        body: JSON.stringify(body),
      }),
    );
  }

  function findVerificationLink(email: OutgoingEmail): URL {
    const link = email.text.split(/\s+/).find((word) => word.includes("/verify-email?token="));

    return new URL(link as string);
  }

  async function countSessions(email: string): Promise<number> {
    const rows = await context.database
      .select({ id: session.id })
      .from(session)
      .innerJoin(user, eq(session.userId, user.id))
      .where(eq(user.email, email));

    return rows.length;
  }

  beforeAll(async () => {
    context = await createTestContext();
  });

  beforeEach(() => {
    sentEmails = [];
    setEmailSenderForTests(async (email) => {
      sentEmails.push(email);
    });
  });

  afterAll(() => {
    setEmailSenderForTests(undefined);
  });

  it("should sign a user up with a uuid id and sign them back in", async () => {
    const created = await createTestUser(context.auth, "leader@example.com", "Leader");

    expect(created.id).toMatch(/^[0-9a-f-]{36}$/);

    const signedIn = await context.auth.api.signInEmail({
      body: { email: "leader@example.com", password: "password123" },
    });

    expect(signedIn.user.id).toBe(created.id);
  });

  it("should sign in a migrated user whose account row holds a legacy bcrypt hash", async () => {
    const migrated = await createTestUser(context.auth, "migrated@example.com");
    const legacyHash = await bcrypt.hash("legacy-pass", 10);

    await context.database
      .update(account)
      .set({ password: legacyHash })
      .where(eq(account.userId, migrated.id));

    const signedIn = await context.auth.api.signInEmail({
      body: { email: "migrated@example.com", password: "legacy-pass" },
    });

    expect(signedIn.user.id).toBe(migrated.id);
  });

  it("should send exactly one verification email on sign-up and create no session", async () => {
    const response = await postJson("/sign-up/email", {
      name: "Newcomer",
      email: "newcomer@example.com",
      password: "password123",
      callbackURL: "/settings",
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.token).toBeNull();
    expect(body.user).toMatchObject({ email: "newcomer@example.com", emailVerified: false });
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(await countSessions("newcomer@example.com")).toBe(0);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]).toMatchObject({
      to: "newcomer@example.com",
      subject: "Confirm your Sunday Setlist email",
    });

    const link = findVerificationLink(sentEmails[0]);

    expect(`${link.origin}${link.pathname}`).toBe(`${ORIGIN}/api/auth/verify-email`);
    expect(link.searchParams.get("callbackURL")).toBe("/settings");
  });

  it("should refuse a sign-in before verification with a 403 EMAIL_NOT_VERIFIED and send a new link", async () => {
    await postJson("/sign-up/email", {
      name: "Waiting",
      email: "waiting@example.com",
      password: "password123",
    });
    sentEmails = [];

    const response = await postJson("/sign-in/email", {
      email: "waiting@example.com",
      password: "password123",
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "EMAIL_NOT_VERIFIED" });
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(await countSessions("waiting@example.com")).toBe(0);
    expect(sentEmails.map((email) => email.to)).toEqual(["waiting@example.com"]);
    expect(findVerificationLink(sentEmails[0]).searchParams.get("callbackURL")).toBe("/");
    await expect(
      context.auth.api.signInEmail({
        body: { email: "waiting@example.com", password: "password123" },
      }),
    ).rejects.toMatchObject({ statusCode: 403, body: { code: "EMAIL_NOT_VERIFIED" } });
  });

  it("should send no link and keep the usual error when the password is wrong for an unverified user", async () => {
    await postJson("/sign-up/email", {
      name: "Guessed",
      email: "guessed@example.com",
      password: "password123",
    });
    sentEmails = [];

    const response = await postJson("/sign-in/email", {
      email: "guessed@example.com",
      password: "not-the-password",
    });

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: "INVALID_EMAIL_OR_PASSWORD" });
    expect(sentEmails).toEqual([]);
  });

  it("should verify through the emailed link, start a session and allow sign-in afterwards", async () => {
    await postJson("/sign-up/email", {
      name: "Verifier",
      email: "verifier@example.com",
      password: "password123",
      callbackURL: "/",
    });

    const verified = await context.auth.handler(new Request(findVerificationLink(sentEmails[0])));
    const [row] = await context.database
      .select({ emailVerified: user.emailVerified })
      .from(user)
      .where(eq(user.email, "verifier@example.com"));

    expect(verified.status).toBe(302);
    expect(verified.headers.get("location")).toBe("/");
    expect(verified.headers.get("set-cookie")).toContain("session_token=");
    expect(row.emailVerified).toBe(true);
    expect(await countSessions("verifier@example.com")).toBe(1);

    sentEmails = [];

    const signedIn = await postJson("/sign-in/email", {
      email: "verifier@example.com",
      password: "password123",
    });

    expect(signedIn.status).toBe(200);
    expect(signedIn.headers.get("set-cookie")).toContain("session_token=");
    expect(sentEmails).toEqual([]);
  });

  it("should sign in a migrated user stored as verified with a bcrypt hash without any email step", async () => {
    const [migrated] = await context.database
      .insert(user)
      .values({ name: "Migrated Leader", email: "migrated-leader@example.com", emailVerified: true })
      .returning({ id: user.id });

    await context.database.insert(account).values({
      userId: migrated.id,
      accountId: migrated.id,
      providerId: "credential",
      password: await bcrypt.hash("supabase-pass", 4),
    });

    const response = await postJson("/sign-in/email", {
      email: "migrated-leader@example.com",
      password: "supabase-pass",
    });

    expect(response.status).toBe(200);
    expect((await response.json()).user.id).toBe(migrated.id);
    expect(response.headers.get("set-cookie")).toContain("session_token=");
    expect(sentEmails).toEqual([]);
  });

  it("should email a returning user a link to the sign-in page that signs them in once", async () => {
    const returning = await createTestUser(context.auth, "returning@example.com");

    sentEmails = [];

    const requested = await postJson("/sign-in/magic-link", { email: "returning@example.com" });
    const link = new URL(
      sentEmails[0].text.split(/\s+/).find((word) => word.includes("/login/link?token=")) as string,
    );
    const verifyUrl = `${ORIGIN}/api/auth/magic-link/verify?token=${link.searchParams.get("token")}`;

    expect(requested.status).toBe(200);
    expect(sentEmails.map((email) => [email.to, email.subject])).toEqual([
      ["returning@example.com", "Your Sunday Setlist sign-in link"],
    ]);
    expect(`${link.origin}${link.pathname}`).toBe(`${ORIGIN}/login/link`);
    expect(sentEmails[0].text).toContain("expires in 15 minutes");
    expect(await countSessions("returning@example.com")).toBe(0);

    const verified = await context.auth.handler(new Request(verifyUrl));

    expect(verified.status).toBe(200);
    expect((await verified.json()).user.id).toBe(returning.id);
    expect(verified.headers.get("set-cookie")).toContain("session_token=");

    const reused = await context.auth.handler(new Request(verifyUrl));

    expect(reused.status).toBe(302);
    expect(reused.headers.get("location")).toContain("error=INVALID_TOKEN");
    expect(reused.headers.get("set-cookie")).toBeNull();
    expect(await countSessions("returning@example.com")).toBe(1);
  });

  it("should answer a sign-in link request for an unknown address the same way and send nothing", async () => {
    await createTestUser(context.auth, "known@example.com");
    sentEmails = [];

    const known = await postJson("/sign-in/magic-link", { email: "known@example.com" });
    const unknown = await postJson("/sign-in/magic-link", { email: "nobody@example.com" });

    expect([unknown.status, await unknown.json()]).toEqual([known.status, await known.json()]);
    expect(sentEmails.map((email) => email.to)).toEqual(["known@example.com"]);
    expect(await countSessions("nobody@example.com")).toBe(0);
  });

  it("should reject a wrong password against a bcrypt hash", async () => {
    const legacyHash = await bcrypt.hash("right", 10);

    await expect(verifyAnyPassword({ hash: legacyHash, password: "wrong" })).resolves.toBe(false);
  });

  it("should create an organization for a user and make them its owner", async () => {
    const owner = await createTestUser(context.auth, "owner@example.com");
    const created = await context.auth.api.createOrganization({
      body: { name: "Grace Church", slug: "grace-church-abc123", userId: owner.id },
    });
    const organizationId = created?.id as string;
    const rows = await context.database
      .select({ role: member.role, name: organization.name })
      .from(member)
      .innerJoin(organization, eq(member.organizationId, organization.id))
      .where(eq(member.organizationId, organizationId));

    expect(rows).toEqual([{ role: "owner", name: "Grace Church" }]);
  });
});
