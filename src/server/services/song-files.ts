import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import type { Database } from "@/db/client";
import { songFiles, songs } from "@/db/schema";
import { getStorage } from "@/server/storage";
import { isUuid, listMemberOrganizationIds, requireMembership } from "./access";
import type { Actor } from "./access";
import { ServiceError } from "./errors";

const UPLOAD_ROOT = "organizations";
const MAX_SIGNED_URL_SECONDS = 8 * 60 * 60;
const MAX_PATHS_PER_REQUEST = 500;
const MAX_EXTENSION_LENGTH = 10;
const CONTENT_TYPE_PATTERN = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i;

/** Returns the storage folder every new upload of an organization must sit in. */
function getUploadPrefix(organizationId: string): string {
  return `${UPLOAD_ROOT}/${organizationId}/`;
}

/** Returns the organization whose upload folder holds the path, or undefined when the path is not a plain file path inside one. */
function getUploadOrganizationId(path: unknown): string | undefined {
  if (typeof path !== "string") {
    return undefined;
  }

  const [root, organizationId, ...rest] = path.split("/");
  // The local disk driver resolves "..", so a dot segment could climb into another organization's folder.
  const isPlain =
    rest.length > 0 &&
    rest.every((segment) => segment !== "" && segment !== "." && segment !== "..") &&
    !/[\\\0]/.test(path);

  return root === UPLOAD_ROOT && isUuid(organizationId) && isPlain ? organizationId : undefined;
}

/** Tells whether a path sits inside the organization's upload folder. */
function isUploadPath(path: unknown, organizationId: string): boolean {
  return getUploadOrganizationId(path) === organizationId;
}

function getExtension(fileName: string): string {
  const dotIndex = fileName.lastIndexOf(".");

  if (dotIndex <= 0) {
    return "";
  }

  const extension = fileName
    .slice(dotIndex + 1)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, MAX_EXTENSION_LENGTH);

  return extension ? `.${extension}` : "";
}

/** Reserves a storage path in the organization's upload folder and returns a URL to PUT the file to; any member may upload. */
async function createSongFileUpload(
  database: Database,
  actor: Actor,
  input: { organizationId: string; fileName: string; contentType: string },
): Promise<{ path: string; uploadUrl: string }> {
  await requireMembership(database, actor, input.organizationId);

  if (typeof input.contentType !== "string" || !CONTENT_TYPE_PATTERN.test(input.contentType)) {
    throw new ServiceError("invalid", "A content type such as application/pdf is required");
  }

  const fileName = typeof input.fileName === "string" ? input.fileName : "";
  const path = `${getUploadPrefix(input.organizationId)}${randomUUID()}${getExtension(fileName)}`;
  const uploadUrl = await getStorage().getUploadUrl(path, input.contentType);

  return { path, uploadUrl };
}

function parseExpiry(expiresInSeconds: number): number {
  if (!Number.isFinite(expiresInSeconds) || expiresInSeconds < 1) {
    throw new ServiceError("invalid", "expiresInSeconds must be a positive number");
  }

  return Math.min(Math.floor(expiresInSeconds), MAX_SIGNED_URL_SECONDS);
}

/** Signs download URLs (8 hours at most) for chart files, throwing `forbidden` for the whole call unless every path is a saved file or a pending upload of an organization the actor belongs to. */
async function signSongFileUrls(
  database: Database,
  actor: Actor,
  input: { paths: string[]; expiresInSeconds: number },
): Promise<Record<string, string>> {
  const expiresInSeconds = parseExpiry(input.expiresInSeconds);
  const isPathList =
    Array.isArray(input.paths) && input.paths.every((path) => typeof path === "string");
  const paths = isPathList ? [...new Set(input.paths)] : [];

  if (!isPathList || paths.length > MAX_PATHS_PER_REQUEST) {
    throw new ServiceError("invalid", `Between 0 and ${MAX_PATHS_PER_REQUEST} paths are allowed`);
  }

  const organizationIds = await listMemberOrganizationIds(database, actor);

  if (paths.length === 0) {
    return {};
  }

  const stored = await database
    .select({ path: songFiles.path, organizationId: songs.organizationId })
    .from(songFiles)
    .innerJoin(songs, eq(songFiles.songId, songs.id))
    .where(inArray(songFiles.path, paths));
  const storedOrganizationIds = new Map(stored.map((row) => [row.path, row.organizationId]));
  const isAllowed = (path: string) =>
    organizationIds.has(storedOrganizationIds.get(path) ?? "") ||
    organizationIds.has(getUploadOrganizationId(path) ?? "");

  if (!paths.every(isAllowed)) {
    throw new ServiceError("forbidden", "You do not have access to one or more of these files");
  }

  const storage = getStorage();
  const urls = await Promise.all(
    paths.map((path) => storage.getDownloadUrl(path, expiresInSeconds)),
  );

  return Object.fromEntries(paths.map((path, index) => [path, urls[index]]));
}

export { createSongFileUpload, getUploadPrefix, isUploadPath, signSongFileUrls };
