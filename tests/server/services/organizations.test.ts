// @vitest-environment node
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { member, organization } from "@/db/schema";
import { requireMembership } from "@/server/services/access";
import {
  canAccessOrganization,
  createOrganization,
  getOrganization,
  listOrganizations,
} from "@/server/services/organizations";
import { createTestContext } from "../test-db";
import type { TestContext } from "../test-db";
import { addTestMember, createActor } from "./helpers";

describe("organizations", () => {
  let context: TestContext;

  beforeAll(async () => {
    context = await createTestContext();
  });

  it("should create an organization owned by the actor with a slug built from its name", async () => {
    const owner = await createActor(context);
    const created = await createOrganization(context.database, context.auth, owner, {
      name: "  Grace Community Church  ",
    });
    const [stored] = await context.database
      .select({ slug: organization.slug })
      .from(organization)
      .where(eq(organization.id, created.id));

    expect(created).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      name: "Grace Community Church",
      role: "owner",
      ownerId: owner.userId,
      createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
    });
    expect(stored.slug).toMatch(/^grace-community-church-[0-9a-f]{8}$/);
  });

  it("should give two organizations with the same name different slugs", async () => {
    const owner = await createActor(context);
    const first = await createOrganization(context.database, context.auth, owner, {
      name: "Twin",
    });
    const second = await createOrganization(context.database, context.auth, owner, {
      name: "Twin",
    });

    expect(second.id).not.toBe(first.id);
  });

  it("should reject a blank organization name", async () => {
    const owner = await createActor(context);

    await expect(
      createOrganization(context.database, context.auth, owner, { name: "   " }),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("should list only the actor's organizations, the one joined first at the top, with each owner", async () => {
    const owner = await createActor(context);
    const outsider = await createActor(context);
    const second = await createOrganization(context.database, context.auth, owner, {
      name: "Second",
    });
    const foreign = await createOrganization(context.database, context.auth, outsider, {
      name: "Foreign",
    });
    const first = await createOrganization(context.database, context.auth, owner, {
      name: "First",
    });
    const joinedAtByOrganizationId = {
      [first.id]: "2026-01-01T00:00:00.000Z",
      [second.id]: "2026-01-02T00:00:00.000Z",
      [foreign.id]: "2026-01-03T00:00:00.000Z",
    };

    await context.auth.api.addMember({
      body: { userId: owner.userId, organizationId: foreign.id, role: "admin" },
    });

    for (const [organizationId, joinedAt] of Object.entries(joinedAtByOrganizationId)) {
      await context.database
        .update(member)
        .set({ createdAt: new Date(joinedAt) })
        .where(and(eq(member.organizationId, organizationId), eq(member.userId, owner.userId)));
    }

    const listed = await listOrganizations(context.database, owner);

    expect(listed).toEqual([
      { ...first, createdAt: "2026-01-01T00:00:00.000Z" },
      { ...second, createdAt: "2026-01-02T00:00:00.000Z" },
      {
        id: foreign.id,
        name: "Foreign",
        role: "admin",
        ownerId: outsider.userId,
        createdAt: "2026-01-03T00:00:00.000Z",
      },
    ]);
    await expect(listOrganizations(context.database, outsider)).resolves.toEqual([foreign]);
  });

  it("should return an empty list for a user with no organization", async () => {
    const loner = await createActor(context);

    await expect(listOrganizations(context.database, loner)).resolves.toEqual([]);
  });

  it("should show one organization to a member and answer not_found to anyone else", async () => {
    const owner = await createActor(context);
    const outsider = await createActor(context);
    const created = await createOrganization(context.database, context.auth, owner, {
      name: "Members Only",
    });
    const joined = await addTestMember(context, created.id);

    await expect(
      getOrganization(context.database, joined, { organizationId: created.id }),
    ).resolves.toMatchObject({ id: created.id, role: "member", ownerId: owner.userId });
    await expect(
      getOrganization(context.database, outsider, { organizationId: created.id }),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      getOrganization(context.database, owner, { organizationId: "not-a-uuid" }),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("should report access only for organizations the actor belongs to", async () => {
    const owner = await createActor(context);
    const outsider = await createActor(context);
    const created = await createOrganization(context.database, context.auth, owner, {
      name: "Access Check",
    });

    await expect(
      canAccessOrganization(context.database, owner, { organizationId: created.id }),
    ).resolves.toBe(true);
    await expect(
      canAccessOrganization(context.database, outsider, { organizationId: created.id }),
    ).resolves.toBe(false);
    await expect(
      canAccessOrganization(context.database, owner, { organizationId: "not-a-uuid" }),
    ).resolves.toBe(false);
  });

  it("should enforce allowed roles and reject an actor without a user id", async () => {
    const owner = await createActor(context);
    const created = await createOrganization(context.database, context.auth, owner, {
      name: "Role Check",
    });
    const joined = await addTestMember(context, created.id);

    await expect(
      requireMembership(context.database, owner, created.id, ["owner"]),
    ).resolves.toEqual({ role: "owner" });
    await expect(
      requireMembership(context.database, joined, created.id, ["owner", "admin"]),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      requireMembership(context.database, { userId: "" }, created.id),
    ).rejects.toMatchObject({ code: "unauthorized" });
    await expect(listOrganizations(context.database, { userId: "" })).rejects.toMatchObject({
      code: "unauthorized",
    });
  });
});
