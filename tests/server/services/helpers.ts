import { randomUUID } from "node:crypto";
import type { Actor, OrganizationRole } from "@/server/services/access";
import { getUploadPrefix } from "@/server/services/song-files";
import type { StorageDriver } from "@/server/storage";
import type { SongFile } from "@/types";
import { createTestUser } from "../test-db";
import type { TestContext } from "../test-db";

type StorageCalls = {
  uploads: Array<{ path: string; contentType: string }>;
  downloads: Array<{ path: string; expiresInSeconds: number }>;
  removed: string[][];
};

type TestOrganization = { organizationId: string; owner: Actor };

let userCount = 0;

/** An in-memory storage driver that records every call instead of touching disk or R2. */
function createFakeStorage(): { driver: StorageDriver; calls: StorageCalls } {
  const calls: StorageCalls = { uploads: [], downloads: [], removed: [] };
  const stored = new Map<string, Uint8Array>();
  const driver: StorageDriver = {
    getUploadUrl: async (path, contentType) => {
      calls.uploads.push({ path, contentType });

      return `https://storage.test/upload/${path}`;
    },
    getDownloadUrl: async (path, expiresInSeconds) => {
      calls.downloads.push({ path, expiresInSeconds });

      return `https://storage.test/download/${path}?expires=${expiresInSeconds}`;
    },
    put: async (path, body) => {
      stored.set(path, body);
    },
    read: async (path) => {
      const body = stored.get(path);

      if (!body) {
        throw new Error(`Nothing is stored at ${path}`);
      }

      return body;
    },
    exists: async () => false,
    remove: async (paths) => {
      calls.removed.push(paths);
      paths.forEach((path) => stored.delete(path));
    },
  };

  return { driver, calls };
}

/** Signs up a new user with a unique email and returns them as an actor. */
async function createActor(context: TestContext, name = "Test User"): Promise<Actor> {
  userCount += 1;

  const created = await createTestUser(context.auth, `user-${userCount}@example.com`, name);

  return { userId: created.id };
}

/** Creates an organization owned by a new user. */
async function createTestOrganization(
  context: TestContext,
  name = "Grace Church",
): Promise<TestOrganization> {
  const owner = await createActor(context, `${name} Owner`);
  const created = await context.auth.api.createOrganization({
    body: { name, slug: `org-${randomUUID()}`, userId: owner.userId },
  });

  return { organizationId: created?.id as string, owner };
}

/** Signs up a new user and adds them to the organization with the given role. */
async function addTestMember(
  context: TestContext,
  organizationId: string,
  role: OrganizationRole = "member",
): Promise<Actor> {
  const actor = await createActor(context, `Test ${role}`);

  await context.auth.api.addMember({ body: { userId: actor.userId, organizationId, role } });

  return actor;
}

/** Builds the client-side description of a file that was just uploaded to the organization's folder. */
function createUploadedFile(organizationId: string, name: string): SongFile {
  return {
    id: randomUUID(),
    name,
    path: `${getUploadPrefix(organizationId)}${randomUUID()}.pdf`,
    type: "application/pdf",
    size: 1024,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export {
  addTestMember,
  createActor,
  createFakeStorage,
  createTestOrganization,
  createUploadedFile,
};
export type { StorageCalls, TestOrganization };
