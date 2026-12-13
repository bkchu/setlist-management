import type * as schema from "../../src/db/schema";
import { isUuid, uuidV5 } from "./ids";
import type {
  SourceData,
  SourceIdentity,
  SourceJoinCode,
  SourceMembership,
  SourceOrganization,
  SourceSetlist,
  SourceSetlistSong,
  SourceSong,
  SourceUser,
  SourceUserSettings,
} from "./source";

type UserRow = typeof schema.user.$inferInsert;
type AccountRow = typeof schema.account.$inferInsert;
type OrganizationRow = typeof schema.organization.$inferInsert;
type MemberRow = typeof schema.member.$inferInsert;
type SongRow = typeof schema.songs.$inferInsert;
type SongFileRow = typeof schema.songFiles.$inferInsert;
type SetlistRow = typeof schema.setlists.$inferInsert;
type SetlistSongRow = typeof schema.setlistSongs.$inferInsert;
type UserSettingsRow = typeof schema.userSettings.$inferInsert;
type JoinCodeRow = typeof schema.joinCodes.$inferInsert;

type SkipCounts = Record<string, number>;
type MemberRole = "owner" | "admin" | "member";
type DuplicateFilePath = { path: string; songId: string };
type OwnerPair = { organizationId: string; userId: string };

type TableName =
  | "user"
  | "account"
  | "organization"
  | "member"
  | "songs"
  | "song_files"
  | "setlists"
  | "setlist_songs"
  | "user_settings"
  | "join_codes";

type PlanRows = {
  user: UserRow[];
  account: AccountRow[];
  organization: OrganizationRow[];
  member: MemberRow[];
  songs: SongRow[];
  song_files: SongFileRow[];
  setlists: SetlistRow[];
  setlist_songs: SetlistSongRow[];
  user_settings: UserSettingsRow[];
  join_codes: JoinCodeRow[];
};

type PlannedTable = {
  /** Rows (or JSON entries, for song_files) read from the source. */
  source: number;
  /** Rows the migration adds that have no source row of their own. */
  derived: number;
  mapped: number;
  skipped: SkipCounts;
  notes: Record<string, number>;
};

type PlanDetails = {
  bannedUserIds: string[];
  nonBcryptHashUserIds: string[];
  ownerlessOrganizationIds: string[];
  unknownRoles: string[];
  duplicateFilePaths: DuplicateFilePath[];
};

type MigrationPlan = {
  rows: PlanRows;
  tables: Record<TableName, PlannedTable>;
  details: PlanDetails;
  owners: OwnerPair[];
};

type FileCandidate = { musicalKey: string | null; position: number; entry: unknown };

const TABLE_NAMES: TableName[] = [
  "user",
  "account",
  "organization",
  "member",
  "songs",
  "song_files",
  "setlists",
  "setlist_songs",
  "user_settings",
  "join_codes",
];

const SOCIAL_PROVIDERS = new Set(["google", "github"]);
const MEMBER_ROLES = new Set<string>(["owner", "admin", "member"]);
// The 2025-06 keyed-files migration copied every legacy file under this pseudo key.
const DEFAULT_FILES_KEY = "default";
const FALLBACK_CONTENT_TYPE = "application/octet-stream";
const MAX_POSTGRES_INTEGER = 2_147_483_647;

const CONTENT_TYPES_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

function countSkip(skipped: SkipCounts, reason: string) {
  skipped[reason] = (skipped[reason] ?? 0) + 1;
}

function sumCounts(counts: SkipCounts): number {
  return Object.values(counts).reduce((total, count) => total + count, 0);
}

/** Parses a database or JSON timestamp, returning null for anything that is not a real date. */
function toDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  const isParseable =
    (typeof value === "string" && value.trim() !== "") || typeof value === "number";

  if (!isParseable) {
    return null;
  }

  const parsed = new Date(value as string | number);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  return value as Record<string, unknown>;
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  return trimmed === "" ? null : trimmed;
}

function hasValue(value: unknown): boolean {
  return value !== null && value !== undefined;
}

/** Lowercases a name into URL-safe words joined by dashes. */
function slugify(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return slug === "" ? "organization" : slug;
}

/** Picks the content type from the file extension when the stored entry has none. */
function contentTypeFromPath(path: string): string {
  const extension = path.includes(".") ? (path.split(".").pop() ?? "").toLowerCase() : "";

  return CONTENT_TYPES_BY_EXTENSION[extension] ?? FALLBACK_CONTENT_TYPE;
}

/** Maps an old membership role onto the three roles the new app knows. */
function mapRole(role: string | null): { role: MemberRole; known: boolean } {
  const normalized = (role ?? "").trim().toLowerCase();

  if (MEMBER_ROLES.has(normalized)) {
    return { role: normalized as MemberRole, known: true };
  }

  return { role: "member", known: false };
}

/** Maps Supabase Auth users to Better Auth users, skipping deleted and email-less ones. */
function mapUsers(sourceUsers: SourceUser[], now: Date) {
  const rows: UserRow[] = [];
  const skipped: SkipCounts = {};
  const bannedUserIds: string[] = [];
  const seenEmails = new Set<string>();

  for (const sourceUser of sourceUsers) {
    const email = nonEmptyString(sourceUser.email)?.toLowerCase() ?? null;

    if (hasValue(sourceUser.deleted_at)) {
      countSkip(skipped, "deleted");
      continue;
    }

    if (!email) {
      countSkip(skipped, "no email");
      continue;
    }

    if (seenEmails.has(email)) {
      countSkip(skipped, "duplicate email");
      continue;
    }

    const metadata = asRecord(sourceUser.raw_user_meta_data) ?? {};
    const createdAt = toDate(sourceUser.created_at) ?? now;
    const bannedUntil = toDate(sourceUser.banned_until);

    seenEmails.add(email);
    rows.push({
      id: sourceUser.id,
      name:
        nonEmptyString(metadata.name) ??
        nonEmptyString(metadata.full_name) ??
        (email.split("@")[0] || email),
      email,
      emailVerified: toDate(sourceUser.email_confirmed_at) !== null,
      image: nonEmptyString(metadata.avatar_url),
      createdAt,
      updatedAt: toDate(sourceUser.updated_at) ?? createdAt,
    });

    if (bannedUntil && bannedUntil.getTime() > now.getTime()) {
      bannedUserIds.push(sourceUser.id);
    }
  }

  return { rows, skipped, bannedUserIds };
}

function providerAccountId(identity: SourceIdentity): string | null {
  const subject = asRecord(identity.identity_data)?.sub;

  if (typeof subject === "number" && Number.isFinite(subject)) {
    return String(subject);
  }

  return nonEmptyString(subject) ?? nonEmptyString(identity.provider_id);
}

function credentialAccount(
  sourceUser: SourceUser,
  passwordHash: string,
  createdAt: Date,
  updatedAt: Date,
): AccountRow {
  return {
    id: uuidV5(`account:${sourceUser.id}:credential`),
    accountId: sourceUser.id,
    providerId: "credential",
    userId: sourceUser.id,
    password: passwordHash,
    createdAt,
    updatedAt,
  };
}

/**
 * Maps Supabase identities to Better Auth accounts, copying the bcrypt hash unchanged.
 * A user with a hash but no `email` identity still gets a credential account.
 */
function mapAccounts(
  sourceUsers: SourceUser[],
  identities: SourceIdentity[],
  migratedUserIds: Set<string>,
  now: Date,
) {
  const usersById = new Map(sourceUsers.map((sourceUser) => [sourceUser.id, sourceUser]));
  const accountsById = new Map<string, AccountRow>();
  const credentialUserIds = new Set<string>();
  const skipped: SkipCounts = {};
  let synthesizedCredential = 0;

  for (const identity of identities) {
    const sourceUser = usersById.get(identity.user_id);
    const provider = (identity.provider ?? "").trim().toLowerCase();
    const createdAt = toDate(identity.created_at) ?? now;
    const updatedAt = toDate(identity.updated_at) ?? createdAt;
    let row: AccountRow | null = null;

    if (!sourceUser || !migratedUserIds.has(identity.user_id)) {
      countSkip(skipped, "user not migrated");
      continue;
    }

    if (provider === "email") {
      const passwordHash = sourceUser.encrypted_password ?? "";

      if (passwordHash === "") {
        countSkip(skipped, "empty password hash");
        continue;
      }

      row = credentialAccount(sourceUser, passwordHash, createdAt, updatedAt);
    } else if (SOCIAL_PROVIDERS.has(provider)) {
      const accountId = providerAccountId(identity);

      if (!accountId) {
        countSkip(skipped, "missing provider account id");
        continue;
      }

      row = {
        id: uuidV5(`account:${sourceUser.id}:${provider}:${accountId}`),
        accountId,
        providerId: provider,
        userId: sourceUser.id,
        password: null,
        createdAt,
        updatedAt,
      };
    } else {
      countSkip(skipped, `unsupported provider: ${provider || "(none)"}`);
      continue;
    }

    if (accountsById.has(row.id as string)) {
      countSkip(skipped, "duplicate identity");
      continue;
    }

    accountsById.set(row.id as string, row);

    if (row.providerId === "credential") {
      credentialUserIds.add(sourceUser.id);
    }
  }

  for (const sourceUser of sourceUsers) {
    const passwordHash = sourceUser.encrypted_password ?? "";
    const needsCredential =
      migratedUserIds.has(sourceUser.id) &&
      passwordHash !== "" &&
      !credentialUserIds.has(sourceUser.id);

    if (needsCredential) {
      const createdAt = toDate(sourceUser.created_at) ?? now;
      const row = credentialAccount(
        sourceUser,
        passwordHash,
        createdAt,
        toDate(sourceUser.updated_at) ?? createdAt,
      );

      accountsById.set(row.id as string, row);
      synthesizedCredential += 1;
    }
  }

  const rows = [...accountsById.values()];
  const nonBcryptHashUserIds = rows
    .filter((row) => typeof row.password === "string" && !row.password.startsWith("$2"))
    .map((row) => row.userId);

  return { rows, skipped, synthesizedCredential, nonBcryptHashUserIds };
}

/** Maps organizations, giving each a slug that stays the same on every run. */
function mapOrganizations(organizations: SourceOrganization[], now: Date) {
  const usedSlugs = new Set<string>();
  const rows: OrganizationRow[] = [];

  for (const sourceOrganization of organizations) {
    const hex = sourceOrganization.id.replaceAll("-", "").toLowerCase();
    const base = slugify(sourceOrganization.name ?? "");
    const shortSlug = `${base}-${hex.slice(0, 8)}`;
    const slug = usedSlugs.has(shortSlug) ? `${base}-${hex}` : shortSlug;

    usedSlugs.add(slug);
    rows.push({
      id: sourceOrganization.id,
      name: sourceOrganization.name,
      slug,
      createdAt: toDate(sourceOrganization.created_at) ?? now,
    });
  }

  return { rows };
}

/**
 * Maps memberships and makes sure each organization's `owner_id` holds an "owner" row.
 * The owner row is upgraded when one exists and inserted with a derived id when not.
 */
function mapMembers(
  memberships: SourceMembership[],
  organizations: SourceOrganization[],
  migratedUserIds: Set<string>,
  now: Date,
) {
  const organizationIds = new Set(organizations.map((sourceOrganization) => sourceOrganization.id));
  const rowsByPair = new Map<string, MemberRow>();
  const skipped: SkipCounts = {};
  const unknownRoles = new Set<string>();
  const ownerlessOrganizationIds: string[] = [];
  const owners: OwnerPair[] = [];
  let unknownRoleRows = 0;
  let ownersInserted = 0;
  let ownersUpgraded = 0;

  for (const membership of memberships) {
    const pairKey = `${membership.organization_id}:${membership.user_id}`;
    const mappedRole = mapRole(membership.role);

    if (!organizationIds.has(membership.organization_id)) {
      countSkip(skipped, "organization missing");
      continue;
    }

    if (!migratedUserIds.has(membership.user_id)) {
      countSkip(skipped, "user not migrated");
      continue;
    }

    if (rowsByPair.has(pairKey)) {
      countSkip(skipped, "duplicate membership");
      continue;
    }

    if (!mappedRole.known) {
      unknownRoles.add(String(membership.role));
      unknownRoleRows += 1;
    }

    rowsByPair.set(pairKey, {
      id: membership.id,
      organizationId: membership.organization_id,
      userId: membership.user_id,
      role: mappedRole.role,
      createdAt: toDate(membership.created_at) ?? now,
    });
  }

  for (const sourceOrganization of organizations) {
    const pairKey = `${sourceOrganization.id}:${sourceOrganization.owner_id}`;
    const existing = rowsByPair.get(pairKey);

    if (!migratedUserIds.has(sourceOrganization.owner_id)) {
      ownerlessOrganizationIds.push(sourceOrganization.id);
      continue;
    }

    owners.push({ organizationId: sourceOrganization.id, userId: sourceOrganization.owner_id });

    if (!existing) {
      rowsByPair.set(pairKey, {
        id: uuidV5(`member:${pairKey}`),
        organizationId: sourceOrganization.id,
        userId: sourceOrganization.owner_id,
        role: "owner",
        createdAt: toDate(sourceOrganization.created_at) ?? now,
      });
      ownersInserted += 1;
    } else if (existing.role !== "owner") {
      existing.role = "owner";
      ownersUpgraded += 1;
    }
  }

  return {
    rows: [...rowsByPair.values()],
    skipped,
    unknownRoles: [...unknownRoles].sort(),
    unknownRoleRows,
    ownersInserted,
    ownersUpgraded,
    ownerlessOrganizationIds,
    owners,
  };
}

function toSectionOrder(value: unknown): schema.StoredSection[] | null {
  return Array.isArray(value) ? (value as schema.StoredSection[]) : null;
}

/** Maps the scalar song columns; the file JSON is handled by `mapSongFiles`. */
function mapSongs(sourceSongs: SourceSong[], organizationIds: Set<string>, now: Date) {
  const rows: SongRow[] = [];
  const skipped: SkipCounts = {};
  let invalidSectionOrder = 0;

  for (const sourceSong of sourceSongs) {
    const createdAt = toDate(sourceSong.created_at) ?? now;

    if (!organizationIds.has(sourceSong.organization_id)) {
      countSkip(skipped, "organization missing");
      continue;
    }

    if (
      hasValue(sourceSong.default_section_order) &&
      !Array.isArray(sourceSong.default_section_order)
    ) {
      invalidSectionOrder += 1;
    }

    rows.push({
      id: sourceSong.id,
      organizationId: sourceSong.organization_id,
      title: sourceSong.title,
      artist: sourceSong.artist ?? "",
      notes: sourceSong.notes,
      defaultSectionOrder: toSectionOrder(sourceSong.default_section_order),
      createdAt,
      updatedAt: toDate(sourceSong.updated_at) ?? createdAt,
    });
  }

  return { rows, skipped, invalidSectionOrder };
}

function listFileCandidates(sourceSong: SourceSong) {
  const keyed: FileCandidate[] = [];
  const legacy: FileCandidate[] = [];
  const defaults: FileCandidate[] = [];
  const malformed: string[] = [];
  const keyedFiles = asRecord(sourceSong.keyed_files);

  if (Array.isArray(sourceSong.files)) {
    sourceSong.files.forEach((entry, position) => {
      legacy.push({ musicalKey: null, position, entry });
    });
  } else if (hasValue(sourceSong.files)) {
    malformed.push("files is not an array");
  }

  if (hasValue(sourceSong.keyed_files) && !keyedFiles) {
    malformed.push("keyed_files is not an object");
  }

  for (const [musicalKey, entries] of Object.entries(keyedFiles ?? {})) {
    const isDefault = musicalKey === DEFAULT_FILES_KEY;

    if (!Array.isArray(entries)) {
      malformed.push("keyed_files value is not an array");
      continue;
    }

    entries.forEach((entry, position) => {
      (isDefault ? defaults : keyed).push({
        musicalKey: isDefault ? null : musicalKey,
        position,
        entry,
      });
    });
  }

  // A path listed both with and without a key keeps its key, because the first occurrence wins.
  return {
    candidates: [...keyed, ...legacy, ...defaults],
    malformed,
    defaultKeyEntries: defaults.length,
  };
}

function parseFileEntry(entry: unknown): Record<string, unknown> | null {
  if (typeof entry !== "string") {
    return asRecord(entry);
  }

  try {
    return asRecord(JSON.parse(entry));
  } catch {
    return null;
  }
}

function parseSize(value: unknown): number {
  const size = typeof value === "string" ? Number(value) : value;
  const isUsable =
    typeof size === "number" && Number.isFinite(size) && size >= 0 && size <= MAX_POSTGRES_INTEGER;

  return isUsable ? Math.round(size) : 0;
}

/**
 * Explodes each song's `files` and `keyed_files` JSON into one row per stored object.
 * Paths are unique across all songs, so a repeated path keeps its first row only.
 */
function mapSongFiles(sourceSongs: SourceSong[], migratedSongIds: Set<string>, now: Date) {
  const rows: SongFileRow[] = [];
  const skipped: SkipCounts = {};
  const duplicates: DuplicateFilePath[] = [];
  const usedPaths = new Set<string>();
  const usedIds = new Set<string>();
  let sourceEntries = 0;
  let defaultKeyEntries = 0;

  for (const sourceSong of sourceSongs) {
    const listed = listFileCandidates(sourceSong);
    const songCreatedAt = toDate(sourceSong.created_at) ?? now;
    const songUpdatedAt = toDate(sourceSong.updated_at) ?? songCreatedAt;

    if (!migratedSongIds.has(sourceSong.id)) {
      continue;
    }

    sourceEntries += listed.candidates.length + listed.malformed.length;
    defaultKeyEntries += listed.defaultKeyEntries;
    listed.malformed.forEach((reason) => countSkip(skipped, reason));

    for (const candidate of listed.candidates) {
      const entry = parseFileEntry(candidate.entry);
      const path = nonEmptyString(entry?.path);

      if (!entry) {
        countSkip(skipped, "entry is not an object");
        continue;
      }

      if (!path) {
        countSkip(skipped, "missing path");
        continue;
      }

      if (usedPaths.has(path)) {
        countSkip(skipped, "duplicate path");
        duplicates.push({ path, songId: sourceSong.id });
        continue;
      }

      const entryId = isUuid(entry.id) ? entry.id.toLowerCase() : null;
      const fileId = entryId && !usedIds.has(entryId) ? entryId : uuidV5(`song-file:${path}`);

      usedPaths.add(path);
      usedIds.add(fileId);
      rows.push({
        id: fileId,
        songId: sourceSong.id,
        musicalKey: candidate.musicalKey,
        name: nonEmptyString(entry.name) ?? (path.split("/").pop() || path),
        path,
        contentType: nonEmptyString(entry.type) ?? contentTypeFromPath(path),
        size: parseSize(entry.size),
        position: candidate.position,
        createdAt: toDate(entry.createdAt) ?? songCreatedAt,
        updatedAt: toDate(entry.updatedAt) ?? songUpdatedAt,
      });
    }
  }

  return { rows, skipped, duplicates, sourceEntries, defaultKeyEntries };
}

/** Maps setlists, skipping any whose organization is gone or whose date is unreadable. */
function mapSetlists(sourceSetlists: SourceSetlist[], organizationIds: Set<string>, now: Date) {
  const rows: SetlistRow[] = [];
  const skipped: SkipCounts = {};

  for (const sourceSetlist of sourceSetlists) {
    const date = toDate(sourceSetlist.date);
    const createdAt = toDate(sourceSetlist.created_at) ?? now;

    if (!organizationIds.has(sourceSetlist.organization_id)) {
      countSkip(skipped, "organization missing");
      continue;
    }

    if (!date) {
      countSkip(skipped, "invalid date");
      continue;
    }

    rows.push({
      id: sourceSetlist.id,
      organizationId: sourceSetlist.organization_id,
      name: sourceSetlist.name,
      date,
      createdAt,
      updatedAt: toDate(sourceSetlist.updated_at) ?? createdAt,
    });
  }

  return { rows, skipped };
}

/** Maps setlist entries, skipping rows whose setlist or song did not migrate. */
function mapSetlistSongs(
  sourceRows: SourceSetlistSong[],
  setlistIds: Set<string>,
  songIds: Set<string>,
  now: Date,
) {
  const rows: SetlistSongRow[] = [];
  const skipped: SkipCounts = {};

  for (const sourceRow of sourceRows) {
    if (!setlistIds.has(sourceRow.setlist_id)) {
      countSkip(skipped, "setlist missing");
      continue;
    }

    if (!songIds.has(sourceRow.song_id)) {
      countSkip(skipped, "song missing");
      continue;
    }

    rows.push({
      id: sourceRow.id,
      setlistId: sourceRow.setlist_id,
      songId: sourceRow.song_id,
      position: sourceRow.order,
      musicalKey: sourceRow.key,
      notes: sourceRow.notes,
      sectionOrder: toSectionOrder(sourceRow.section_order),
      createdAt: toDate(sourceRow.created_at) ?? now,
    });
  }

  return { rows, skipped };
}

/** Reduces the stored one-touch JSON to `{ songIds }` holding only songs that migrated. */
function normalizeOneTouchSongs(value: unknown, songIds: Set<string>) {
  const listed = Array.isArray(value) ? value : asRecord(value)?.songIds;
  const candidates = Array.isArray(listed) ? listed : [];
  const kept: string[] = [];

  for (const candidate of candidates) {
    const songId = typeof candidate === "string" ? candidate.toLowerCase() : null;

    if (songId && songIds.has(songId) && !kept.includes(songId)) {
      kept.push(songId);
    }
  }

  return { oneTouchSongs: { songIds: kept }, dropped: candidates.length - kept.length };
}

function settingsRecency(row: SourceUserSettings): number {
  return (toDate(row.updated_at) ?? toDate(row.created_at) ?? new Date(0)).getTime();
}

/** Maps settings to one row per user, keeping the most recently updated when there are several. */
function mapUserSettings(
  sourceRows: SourceUserSettings[],
  migratedUserIds: Set<string>,
  songIds: Set<string>,
  now: Date,
) {
  const latestByUser = new Map<string, SourceUserSettings>();
  const skipped: SkipCounts = {};
  const rows: UserSettingsRow[] = [];
  let droppedSongIds = 0;

  for (const sourceRow of sourceRows) {
    const current = latestByUser.get(sourceRow.user_id);

    if (!migratedUserIds.has(sourceRow.user_id)) {
      countSkip(skipped, "user not migrated");
      continue;
    }

    if (current) {
      countSkip(skipped, "older duplicate");
    }

    if (!current || settingsRecency(sourceRow) > settingsRecency(current)) {
      latestByUser.set(sourceRow.user_id, sourceRow);
    }
  }

  for (const sourceRow of latestByUser.values()) {
    const normalized = normalizeOneTouchSongs(sourceRow.one_touch_songs, songIds);
    const createdAt = toDate(sourceRow.created_at) ?? now;

    droppedSongIds += normalized.dropped;
    rows.push({
      userId: sourceRow.user_id,
      oneTouchSongs: normalized.oneTouchSongs,
      createdAt,
      updatedAt: toDate(sourceRow.updated_at) ?? createdAt,
    });
  }

  return { rows, skipped, droppedSongIds };
}

/** Maps join codes, clearing `used_by` when that user did not migrate. */
function mapJoinCodes(
  sourceRows: SourceJoinCode[],
  organizationIds: Set<string>,
  migratedUserIds: Set<string>,
  now: Date,
) {
  const rows: JoinCodeRow[] = [];
  const skipped: SkipCounts = {};
  const usedCodes = new Set<string>();
  let usedByCleared = 0;

  for (const sourceRow of sourceRows) {
    const expiresAt = toDate(sourceRow.expires_at);
    const keepsUsedBy = sourceRow.used_by !== null && migratedUserIds.has(sourceRow.used_by);

    if (!organizationIds.has(sourceRow.organization_id)) {
      countSkip(skipped, "organization missing");
      continue;
    }

    if (!migratedUserIds.has(sourceRow.created_by)) {
      countSkip(skipped, "creator not migrated");
      continue;
    }

    if (!expiresAt) {
      countSkip(skipped, "invalid expiry");
      continue;
    }

    if (usedCodes.has(sourceRow.code)) {
      countSkip(skipped, "duplicate code");
      continue;
    }

    if (sourceRow.used_by !== null && !keepsUsedBy) {
      usedByCleared += 1;
    }

    usedCodes.add(sourceRow.code);
    rows.push({
      id: sourceRow.id,
      code: sourceRow.code,
      organizationId: sourceRow.organization_id,
      createdBy: sourceRow.created_by,
      expiresAt,
      usedAt: toDate(sourceRow.used_at),
      usedBy: keepsUsedBy ? sourceRow.used_by : null,
      createdAt: toDate(sourceRow.created_at) ?? now,
    });
  }

  return { rows, skipped, usedByCleared };
}

function planTable(
  source: number,
  mapped: number,
  skipped: SkipCounts = {},
  derived = 0,
  notes: Record<string, number> = {},
): PlannedTable {
  return { source, derived, mapped, skipped, notes };
}

/** Runs every mapping in dependency order and collects the rows, counts and things to report. */
function buildMigrationPlan(sourceData: SourceData, now: Date): MigrationPlan {
  const users = mapUsers(sourceData.users, now);
  const userIds = new Set(users.rows.map((row) => row.id as string));
  const accounts = mapAccounts(sourceData.users, sourceData.identities, userIds, now);
  const organizations = mapOrganizations(sourceData.organizations, now);
  const organizationIds = new Set(organizations.rows.map((row) => row.id as string));
  const members = mapMembers(sourceData.memberships, sourceData.organizations, userIds, now);
  const songs = mapSongs(sourceData.songs, organizationIds, now);
  const songIds = new Set(songs.rows.map((row) => row.id as string));
  const songFiles = mapSongFiles(sourceData.songs, songIds, now);
  const setlists = mapSetlists(sourceData.setlists, organizationIds, now);
  const setlistIds = new Set(setlists.rows.map((row) => row.id as string));
  const setlistSongs = mapSetlistSongs(sourceData.setlistSongs, setlistIds, songIds, now);
  const userSettings = mapUserSettings(sourceData.userSettings, userIds, songIds, now);
  const joinCodes = mapJoinCodes(sourceData.joinCodes, organizationIds, userIds, now);

  return {
    rows: {
      user: users.rows,
      account: accounts.rows,
      organization: organizations.rows,
      member: members.rows,
      songs: songs.rows,
      song_files: songFiles.rows,
      setlists: setlists.rows,
      setlist_songs: setlistSongs.rows,
      user_settings: userSettings.rows,
      join_codes: joinCodes.rows,
    },
    tables: {
      user: planTable(sourceData.users.length, users.rows.length, users.skipped),
      account: planTable(
        sourceData.identities.length,
        accounts.rows.length,
        accounts.skipped,
        accounts.synthesizedCredential,
        {
          "credential accounts added for users with a hash but no email identity":
            accounts.synthesizedCredential,
        },
      ),
      organization: planTable(sourceData.organizations.length, organizations.rows.length),
      member: planTable(
        sourceData.memberships.length,
        members.rows.length,
        members.skipped,
        members.ownersInserted,
        {
          "owner rows inserted": members.ownersInserted,
          "rows upgraded to owner": members.ownersUpgraded,
          "unknown roles mapped to member": members.unknownRoleRows,
        },
      ),
      songs: planTable(sourceData.songs.length, songs.rows.length, songs.skipped, 0, {
        "default_section_order dropped (not an array)": songs.invalidSectionOrder,
      }),
      song_files: planTable(songFiles.sourceEntries, songFiles.rows.length, songFiles.skipped, 0, {
        'entries under the "default" key stored without a key': songFiles.defaultKeyEntries,
      }),
      setlists: planTable(sourceData.setlists.length, setlists.rows.length, setlists.skipped),
      setlist_songs: planTable(
        sourceData.setlistSongs.length,
        setlistSongs.rows.length,
        setlistSongs.skipped,
      ),
      user_settings: planTable(
        sourceData.userSettings.length,
        userSettings.rows.length,
        userSettings.skipped,
        0,
        { "one-touch song ids dropped (song missing or repeated)": userSettings.droppedSongIds },
      ),
      join_codes: planTable(
        sourceData.joinCodes.length,
        joinCodes.rows.length,
        joinCodes.skipped,
        0,
        {
          "used_by cleared (user not migrated)": joinCodes.usedByCleared,
        },
      ),
    },
    details: {
      bannedUserIds: users.bannedUserIds,
      nonBcryptHashUserIds: accounts.nonBcryptHashUserIds,
      ownerlessOrganizationIds: members.ownerlessOrganizationIds,
      unknownRoles: members.unknownRoles,
      duplicateFilePaths: songFiles.duplicates,
    },
    owners: members.owners,
  };
}

export {
  buildMigrationPlan,
  contentTypeFromPath,
  mapAccounts,
  mapJoinCodes,
  mapMembers,
  mapOrganizations,
  mapRole,
  mapSetlistSongs,
  mapSetlists,
  mapSongFiles,
  mapSongs,
  mapUserSettings,
  mapUsers,
  normalizeOneTouchSongs,
  slugify,
  sumCounts,
  TABLE_NAMES,
  toDate,
};
export type {
  AccountRow,
  DuplicateFilePath,
  MemberRole,
  MigrationPlan,
  OwnerPair,
  PlanDetails,
  PlannedTable,
  PlanRows,
  SkipCounts,
  SongFileRow,
  TableName,
};
