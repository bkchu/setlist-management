// @vitest-environment node
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { account, member, organization } from "@/db/schema";
import { createTestContext, createTestUser } from "../../tests/server/test-db";
import type { TestContext } from "../../tests/server/test-db";
import { verifyAnyPassword } from "./auth";

describe("auth", () => {
  let context: TestContext;

  beforeAll(async () => {
    context = await createTestContext();
  });

  it("should sign a user up with a uuid id and sign them back in", async () => {
    const created = await createTestUser(context.auth, "leader@example.com", "Leader");

    expect(created.id).toMatch(/^[0-9a-f-]{36}$/);

    const signedIn = await context.auth.api.signInEmail({
      body: { email: "leader@example.com", password: "password123" },
    });

    expect(signedIn.user.id).toBe(created.id);
  });

  it("should sign in a migrated user whose account row holds a Supabase bcrypt hash", async () => {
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
