// @vitest-environment node
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { joinCodes, member as memberTable } from "@/db/schema";
import type { Auth } from "@/server/auth";
import type { Actor } from "@/server/services/access";
import {
  createJoinCode,
  listJoinCodes,
  redeemJoinCode,
  revokeJoinCode,
  validateJoinCode,
} from "@/server/services/join-codes";
import { listOrganizations } from "@/server/services/organizations";
import { createTestContext } from "../test-db";
import type { TestContext } from "../test-db";
import { addTestMember, createActor, createTestOrganization } from "./helpers";
import type { TestOrganization } from "./helpers";

const HOUR_IN_MILLISECONDS = 60 * 60 * 1000;

describe("join-codes", () => {
  let context: TestContext;
  let home: TestOrganization;
  let other: TestOrganization;
  let admin: Actor;
  let member: Actor;

  async function expireCode(joinCodeId: string) {
    await context.database
      .update(joinCodes)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(joinCodes.id, joinCodeId));
  }

  async function countMemberships(actor: Actor, organizationId: string): Promise<number> {
    const rows = await context.database
      .select({ id: memberTable.id })
      .from(memberTable)
      .where(
        and(eq(memberTable.userId, actor.userId), eq(memberTable.organizationId, organizationId)),
      );

    return rows.length;
  }

  beforeAll(async () => {
    context = await createTestContext();
    home = await createTestOrganization(context, "Home Church");
    other = await createTestOrganization(context, "Other Church");
    admin = await addTestMember(context, home.organizationId, "admin");
    member = await addTestMember(context, home.organizationId);
  });

  it("should let the owner create an eight-character code that expires in 24 hours by default", async () => {
    const before = Date.now();
    const created = await createJoinCode(context.database, home.owner, {
      organizationId: home.organizationId,
    });
    const lifetime = new Date(created.expiresAt).getTime() - before;

    expect(created).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      organizationId: home.organizationId,
      code: expect.stringMatching(/^[A-Z2-9]{8}$/),
      createdBy: home.owner.userId,
      createdAt: expect.any(String),
      expiresAt: expect.any(String),
      usedAt: undefined,
      usedBy: undefined,
      usedByName: undefined,
      usedByEmail: undefined,
    });
    expect(lifetime).toBeGreaterThanOrEqual(24 * HOUR_IN_MILLISECONDS);
    expect(lifetime).toBeLessThan(24 * HOUR_IN_MILLISECONDS + 60_000);
  });

  it("should honor a custom expiry and reject one that is out of range", async () => {
    const before = Date.now();
    const created = await createJoinCode(context.database, home.owner, {
      organizationId: home.organizationId,
      expiresInHours: 168,
    });
    const lifetime = new Date(created.expiresAt).getTime() - before;

    expect(lifetime).toBeGreaterThanOrEqual(168 * HOUR_IN_MILLISECONDS);
    expect(lifetime).toBeLessThan(168 * HOUR_IN_MILLISECONDS + 60_000);
    await expect(
      createJoinCode(context.database, home.owner, {
        organizationId: home.organizationId,
        expiresInHours: -1,
      }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      createJoinCode(context.database, home.owner, {
        organizationId: home.organizationId,
        expiresInHours: 24 * 365,
      }),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("should refuse to create a code for an admin, a plain member or an outsider", async () => {
    for (const actor of [admin, member, other.owner]) {
      await expect(
        createJoinCode(context.database, actor, { organizationId: home.organizationId }),
      ).rejects.toMatchObject({ code: "forbidden" });
    }
  });

  it("should list codes newest first to any member and refuse an outsider", async () => {
    const organization = await createTestOrganization(context, "Listing Church");
    const plainMember = await addTestMember(context, organization.organizationId);
    const createdAtByLabel = {
      middle: "2026-01-02T00:00:00.000Z",
      newest: "2026-01-03T00:00:00.000Z",
      oldest: "2026-01-01T00:00:00.000Z",
    };
    const idsByLabel: Record<string, string> = {};

    for (const [label, createdAt] of Object.entries(createdAtByLabel)) {
      const created = await createJoinCode(context.database, organization.owner, {
        organizationId: organization.organizationId,
      });

      idsByLabel[label] = created.id;
      await context.database
        .update(joinCodes)
        .set({ createdAt: new Date(createdAt) })
        .where(eq(joinCodes.id, created.id));
    }

    const listed = await listJoinCodes(context.database, plainMember, {
      organizationId: organization.organizationId,
    });

    expect(listed.map((code) => [code.id, code.createdAt])).toEqual([
      [idsByLabel.newest, createdAtByLabel.newest],
      [idsByLabel.middle, createdAtByLabel.middle],
      [idsByLabel.oldest, createdAtByLabel.oldest],
    ]);
    await expect(
      listJoinCodes(context.database, other.owner, { organizationId: organization.organizationId }),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it("should let only the owner revoke a code and hide it from outsiders", async () => {
    const created = await createJoinCode(context.database, home.owner, {
      organizationId: home.organizationId,
    });

    await expect(
      revokeJoinCode(context.database, other.owner, { joinCodeId: created.id }),
    ).rejects.toMatchObject({ code: "not_found" });

    for (const actor of [admin, member]) {
      await expect(
        revokeJoinCode(context.database, actor, { joinCodeId: created.id }),
      ).rejects.toMatchObject({ code: "forbidden" });
    }

    await expect(validateJoinCode(context.database, { code: created.code })).resolves.toMatchObject(
      { isValid: true },
    );

    await revokeJoinCode(context.database, home.owner, { joinCodeId: created.id });

    await expect(validateJoinCode(context.database, { code: created.code })).resolves.toEqual({
      isValid: false,
    });
    await expect(
      revokeJoinCode(context.database, home.owner, { joinCodeId: created.id }),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("should tell a signed-out visitor the organization behind a valid code, ignoring case and spaces", async () => {
    const created = await createJoinCode(context.database, home.owner, {
      organizationId: home.organizationId,
    });
    const validation = await validateJoinCode(context.database, {
      code: `  ${created.code.toLowerCase()} `,
    });

    expect(validation).toEqual({
      isValid: true,
      organizationId: home.organizationId,
      organizationName: "Home Church",
      isExpired: false,
      isUsed: false,
      expiresAt: created.expiresAt,
      usedAt: undefined,
    });
    await expect(validateJoinCode(context.database, { code: "NOPE0000" })).resolves.toEqual({
      isValid: false,
    });
  });

  it("should add the redeemer as a member, mark the code used and show them in the list", async () => {
    const newcomer = await createActor(context, "Nadia Newcomer");
    const created = await createJoinCode(context.database, home.owner, {
      organizationId: home.organizationId,
    });
    const redemption = await redeemJoinCode(context.database, context.auth, newcomer, {
      code: created.code.toLowerCase(),
    });
    const organizations = await listOrganizations(context.database, newcomer);
    const listed = await listJoinCodes(context.database, home.owner, {
      organizationId: home.organizationId,
    });
    const used = listed.find((code) => code.id === created.id);

    expect(redemption).toEqual({
      organizationId: home.organizationId,
      organizationName: "Home Church",
      alreadyMember: false,
    });
    expect(organizations).toMatchObject([{ id: home.organizationId, role: "member" }]);
    expect(used).toMatchObject({
      usedAt: expect.any(String),
      usedBy: "Nadia Newcomer",
      usedByName: "Nadia Newcomer",
      usedByEmail: expect.stringMatching(/@example\.com$/),
    });
  });

  it("should hide the organization once a code is used and reject the next redeemer", async () => {
    const first = await createActor(context);
    const second = await createActor(context);
    const created = await createJoinCode(context.database, home.owner, {
      organizationId: home.organizationId,
    });

    await redeemJoinCode(context.database, context.auth, first, { code: created.code });

    await expect(validateJoinCode(context.database, { code: created.code })).resolves.toEqual({
      isValid: false,
      organizationId: undefined,
      organizationName: undefined,
      isExpired: false,
      isUsed: true,
      expiresAt: created.expiresAt,
      usedAt: expect.any(String),
    });
    await expect(
      redeemJoinCode(context.database, context.auth, second, { code: created.code }),
    ).rejects.toMatchObject({ code: "conflict" });
    await expect(countMemberships(second, home.organizationId)).resolves.toBe(0);
  });

  it("should reject an expired code and an unknown code", async () => {
    const newcomer = await createActor(context);
    const created = await createJoinCode(context.database, home.owner, {
      organizationId: home.organizationId,
    });

    await expireCode(created.id);

    await expect(validateJoinCode(context.database, { code: created.code })).resolves.toMatchObject(
      { isValid: false, isExpired: true, isUsed: false, organizationName: undefined },
    );
    await expect(
      redeemJoinCode(context.database, context.auth, newcomer, { code: created.code }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      redeemJoinCode(context.database, context.auth, newcomer, { code: "NOPE0000" }),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(countMemberships(newcomer, home.organizationId)).resolves.toBe(0);
  });

  it("should report alreadyMember without a second membership when the redeemer redeems twice", async () => {
    const newcomer = await createActor(context);
    const created = await createJoinCode(context.database, home.owner, {
      organizationId: home.organizationId,
    });

    await redeemJoinCode(context.database, context.auth, newcomer, { code: created.code });

    await expect(
      redeemJoinCode(context.database, context.auth, newcomer, { code: created.code }),
    ).resolves.toMatchObject({ alreadyMember: true });
    await expect(countMemberships(newcomer, home.organizationId)).resolves.toBe(1);
  });

  it("should leave the code unused when an existing member redeems it", async () => {
    const created = await createJoinCode(context.database, home.owner, {
      organizationId: home.organizationId,
    });

    await expect(
      redeemJoinCode(context.database, context.auth, member, { code: created.code }),
    ).resolves.toEqual({
      organizationId: home.organizationId,
      organizationName: "Home Church",
      alreadyMember: true,
    });
    await expect(validateJoinCode(context.database, { code: created.code })).resolves.toMatchObject(
      { isValid: true },
    );
    await expect(countMemberships(member, home.organizationId)).resolves.toBe(1);
  });

  it("should let exactly one of two concurrent redeemers win a code", async () => {
    const first = await createActor(context);
    const second = await createActor(context);
    const created = await createJoinCode(context.database, home.owner, {
      organizationId: home.organizationId,
    });
    const results = await Promise.allSettled([
      redeemJoinCode(context.database, context.auth, first, { code: created.code }),
      redeemJoinCode(context.database, context.auth, second, { code: created.code }),
    ]);
    const memberships = await Promise.all([
      countMemberships(first, home.organizationId),
      countMemberships(second, home.organizationId),
    ]);
    const rejected = results.filter((result) => result.status === "rejected");

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(rejected).toMatchObject([{ reason: { code: "conflict" } }]);
    expect(memberships.reduce((total, count) => total + count, 0)).toBe(1);
    expect(memberships[results[0].status === "fulfilled" ? 0 : 1]).toBe(1);
  });

  it("should release the code when adding the member fails", async () => {
    const newcomer = await createActor(context);
    const created = await createJoinCode(context.database, home.owner, {
      organizationId: home.organizationId,
    });
    const failingAuth = {
      api: {
        addMember: async () => {
          throw new Error("membership store is down");
        },
      },
    } as unknown as Auth;

    await expect(
      redeemJoinCode(context.database, failingAuth, newcomer, { code: created.code }),
    ).rejects.toThrow("membership store is down");
    await expect(validateJoinCode(context.database, { code: created.code })).resolves.toMatchObject(
      { isValid: true, isUsed: false },
    );
    await expect(
      redeemJoinCode(context.database, context.auth, newcomer, { code: created.code }),
    ).resolves.toMatchObject({ alreadyMember: false });
  });
});
