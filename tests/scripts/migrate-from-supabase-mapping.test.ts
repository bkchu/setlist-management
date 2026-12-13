// @vitest-environment node
import { describe, expect, it } from "vitest";
import { isUuid, uuidV5 } from "../../scripts/migrate-from-supabase/ids";
import {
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
  toDate,
} from "../../scripts/migrate-from-supabase/mapping";
import type {
  SourceIdentity,
  SourceJoinCode,
  SourceMembership,
  SourceOrganization,
  SourceSetlistSong,
  SourceSong,
  SourceUser,
  SourceUserSettings,
} from "../../scripts/migrate-from-supabase/source";
import { checkAccounting } from "../../scripts/migrate-from-supabase/write";

const NOW = new Date("2025-07-01T00:00:00Z");
const CREATED = new Date("2025-01-01T00:00:00Z");
const UPDATED = new Date("2025-02-01T00:00:00Z");
const BCRYPT_HASH = "$2a$10$abcdefghijklmnopqrstuvABCDEFGHIJKLMNOPQRSTUVWXYZ0123456";

const USER_ONE = "a0000000-0000-4000-8000-000000000001";
const USER_TWO = "a0000000-0000-4000-8000-000000000002";
const ORGANIZATION_ONE = "11111111-0000-4000-8000-000000000001";
const ORGANIZATION_TWO = "22222222-0000-4000-8000-000000000002";
const SONG_ONE = "c0000000-0000-4000-8000-000000000001";
const SONG_TWO = "c0000000-0000-4000-8000-000000000002";
const SETLIST_ONE = "d0000000-0000-4000-8000-000000000001";
const FILE_ONE = "0f000000-0000-4000-8000-000000000001";

function makeUser(overrides: Partial<SourceUser> = {}): SourceUser {
  return {
    id: USER_ONE,
    email: "leader@example.com",
    encrypted_password: BCRYPT_HASH,
    email_confirmed_at: CREATED,
    raw_user_meta_data: {},
    created_at: CREATED,
    updated_at: UPDATED,
    deleted_at: null,
    banned_until: null,
    ...overrides,
  };
}

function makeIdentity(overrides: Partial<SourceIdentity> = {}): SourceIdentity {
  return {
    id: "1d000000-0000-4000-8000-000000000001",
    user_id: USER_ONE,
    provider: "email",
    provider_id: USER_ONE,
    identity_data: { sub: USER_ONE },
    created_at: CREATED,
    updated_at: UPDATED,
    ...overrides,
  };
}

function makeOrganization(overrides: Partial<SourceOrganization> = {}): SourceOrganization {
  return {
    id: ORGANIZATION_ONE,
    name: "Grace Church",
    owner_id: USER_ONE,
    created_at: CREATED,
    updated_at: UPDATED,
    ...overrides,
  };
}

function makeMembership(overrides: Partial<SourceMembership> = {}): SourceMembership {
  return {
    id: "b0000000-0000-4000-8000-000000000001",
    user_id: USER_ONE,
    organization_id: ORGANIZATION_ONE,
    role: "member",
    created_at: CREATED,
    ...overrides,
  };
}

function makeSong(overrides: Partial<SourceSong> = {}): SourceSong {
  return {
    id: SONG_ONE,
    organization_id: ORGANIZATION_ONE,
    title: "Doxology",
    artist: "Thomas Ken",
    notes: null,
    files: null,
    keyed_files: {},
    default_section_order: null,
    created_at: CREATED,
    updated_at: UPDATED,
    ...overrides,
  };
}

function makeSetlistSong(overrides: Partial<SourceSetlistSong> = {}): SourceSetlistSong {
  return {
    id: "e0000000-0000-4000-8000-000000000001",
    setlist_id: SETLIST_ONE,
    song_id: SONG_ONE,
    order: 0,
    key: "G",
    notes: null,
    section_order: null,
    created_at: CREATED,
    ...overrides,
  };
}

function makeSettings(overrides: Partial<SourceUserSettings> = {}): SourceUserSettings {
  return {
    id: "5e000000-0000-4000-8000-000000000001",
    user_id: USER_ONE,
    one_touch_songs: { songIds: [] },
    created_at: CREATED,
    updated_at: UPDATED,
    ...overrides,
  };
}

function makeJoinCode(overrides: Partial<SourceJoinCode> = {}): SourceJoinCode {
  return {
    id: "f0000000-0000-4000-8000-000000000001",
    code: "ABCD1234",
    organization_id: ORGANIZATION_ONE,
    created_by: USER_ONE,
    expires_at: new Date("2999-01-01T00:00:00Z"),
    used_at: null,
    used_by: null,
    created_at: CREATED,
    ...overrides,
  };
}

describe("ids", () => {
  it("should produce the RFC 4122 version 5 UUID for a known name and namespace", () => {
    expect(uuidV5("www.example.com", "6ba7b810-9dad-11d1-80b4-00c04fd430c8")).toBe(
      "2ed6657d-e927-568b-95e1-2665a8aea6a2",
    );
  });

  it("should derive the same id for the same name and a different id for another name", () => {
    expect(uuidV5("song-file:a.pdf")).toBe(uuidV5("song-file:a.pdf"));
    expect(uuidV5("song-file:a.pdf")).not.toBe(uuidV5("song-file:b.pdf"));
    expect(isUuid(uuidV5("song-file:a.pdf"))).toBe(true);
  });

  it("should accept canonical UUIDs only", () => {
    expect(isUuid(FILE_ONE)).toBe(true);
    expect(isUuid(FILE_ONE.toUpperCase())).toBe(true);
    expect(isUuid("1700000000000-abc")).toBe(false);
    expect(isUuid(42)).toBe(false);
    expect(isUuid(undefined)).toBe(false);
  });
});

describe("toDate", () => {
  it("should parse dates and ISO strings and reject everything else", () => {
    expect(toDate(CREATED)).toBe(CREATED);
    expect(toDate("2025-01-01T00:00:00.000Z")).toEqual(CREATED);
    expect(toDate("not a date")).toBeNull();
    expect(toDate("")).toBeNull();
    expect(toDate(null)).toBeNull();
    expect(toDate({})).toBeNull();
    expect(toDate(new Date("nope"))).toBeNull();
  });
});

describe("mapUsers", () => {
  it("should keep the id and timestamps, lowercase the email and read name and image from metadata", () => {
    const result = mapUsers(
      [
        makeUser({
          email: "Leader@Example.COM",
          raw_user_meta_data: {
            name: "Lee Leader",
            full_name: "Ignored",
            avatar_url: "https://img/lee.png",
          },
        }),
      ],
      NOW,
    );

    expect(result.rows).toEqual([
      {
        id: USER_ONE,
        name: "Lee Leader",
        email: "leader@example.com",
        emailVerified: true,
        image: "https://img/lee.png",
        createdAt: CREATED,
        updatedAt: UPDATED,
      },
    ]);
    expect(result.skipped).toEqual({});
  });

  it("should fall back from name to full_name to the part of the email before the @", () => {
    const result = mapUsers(
      [
        makeUser({
          id: USER_ONE,
          email: "one@example.com",
          raw_user_meta_data: { full_name: "Full Name" },
        }),
        makeUser({ id: USER_TWO, email: "two@example.com", raw_user_meta_data: { name: "  " } }),
        makeUser({ id: SONG_ONE, email: "three@example.com", raw_user_meta_data: null }),
      ],
      NOW,
    );

    expect(result.rows.map((row) => row.name)).toEqual(["Full Name", "two", "three"]);
    expect(result.rows.map((row) => row.image)).toEqual([null, null, null]);
  });

  it("should mark the email unverified when email_confirmed_at is null", () => {
    const result = mapUsers([makeUser({ email_confirmed_at: null })], NOW);

    expect(result.rows[0].emailVerified).toBe(false);
  });

  it("should skip and count deleted users, users with no email and repeated emails", () => {
    const result = mapUsers(
      [
        makeUser({ id: USER_ONE }),
        makeUser({ id: USER_TWO, email: "gone@example.com", deleted_at: UPDATED }),
        makeUser({ id: SONG_ONE, email: null }),
        makeUser({ id: SONG_TWO, email: "   " }),
        makeUser({ id: SETLIST_ONE, email: "LEADER@example.com" }),
      ],
      NOW,
    );

    expect(result.rows.map((row) => row.id)).toEqual([USER_ONE]);
    expect(result.skipped).toEqual({ deleted: 1, "no email": 2, "duplicate email": 1 });
  });

  it("should report but still migrate users banned into the future", () => {
    const result = mapUsers(
      [
        makeUser({ id: USER_ONE, banned_until: new Date("2999-01-01T00:00:00Z") }),
        makeUser({
          id: USER_TWO,
          email: "two@example.com",
          banned_until: new Date("2020-01-01T00:00:00Z"),
        }),
      ],
      NOW,
    );

    expect(result.rows).toHaveLength(2);
    expect(result.bannedUserIds).toEqual([USER_ONE]);
  });

  it("should use the run time when the source has no created_at", () => {
    const result = mapUsers([makeUser({ created_at: null, updated_at: null })], NOW);

    expect(result.rows[0]).toMatchObject({ createdAt: NOW, updatedAt: NOW });
  });
});

describe("mapAccounts", () => {
  const migrated = new Set([USER_ONE, USER_TWO]);

  it("should turn an email identity into a credential account holding the unchanged hash", () => {
    const result = mapAccounts([makeUser()], [makeIdentity()], migrated, NOW);

    expect(result.rows).toEqual([
      {
        id: uuidV5(`account:${USER_ONE}:credential`),
        accountId: USER_ONE,
        providerId: "credential",
        userId: USER_ONE,
        password: BCRYPT_HASH,
        createdAt: CREATED,
        updatedAt: UPDATED,
      },
    ]);
    expect(result.synthesizedCredential).toBe(0);
    expect(result.nonBcryptHashUserIds).toEqual([]);
  });

  it("should skip and count an email identity whose user has an empty hash", () => {
    const empty = mapAccounts(
      [makeUser({ encrypted_password: "" })],
      [makeIdentity()],
      migrated,
      NOW,
    );
    const missing = mapAccounts(
      [makeUser({ encrypted_password: null })],
      [makeIdentity()],
      migrated,
      NOW,
    );

    expect(empty.rows).toEqual([]);
    expect(empty.skipped).toEqual({ "empty password hash": 1 });
    expect(missing.skipped).toEqual({ "empty password hash": 1 });
  });

  it("should map google and github identities using identity_data.sub, then provider_id", () => {
    const result = mapAccounts(
      [makeUser({ encrypted_password: null })],
      [
        makeIdentity({
          provider: "google",
          provider_id: "ignored",
          identity_data: { sub: "google-sub" },
        }),
        makeIdentity({ provider: "github", provider_id: "12345", identity_data: {} }),
      ],
      migrated,
      NOW,
    );

    expect(result.rows).toEqual([
      expect.objectContaining({
        providerId: "google",
        accountId: "google-sub",
        password: null,
        userId: USER_ONE,
      }),
      expect.objectContaining({
        providerId: "github",
        accountId: "12345",
        password: null,
        userId: USER_ONE,
      }),
    ]);
    expect(result.rows[0].id).toBe(uuidV5(`account:${USER_ONE}:google:google-sub`));
  });

  it("should accept a numeric sub and skip a social identity with no account id at all", () => {
    const result = mapAccounts(
      [makeUser({ encrypted_password: null })],
      [
        makeIdentity({ provider: "github", provider_id: "", identity_data: { sub: 98765 } }),
        makeIdentity({ provider: "google", provider_id: null, identity_data: null }),
      ],
      migrated,
      NOW,
    );

    expect(result.rows.map((row) => row.accountId)).toEqual(["98765"]);
    expect(result.skipped).toEqual({ "missing provider account id": 1 });
  });

  it("should count and skip other providers and identities of users that were not migrated", () => {
    const result = mapAccounts(
      [
        makeUser({ encrypted_password: null }),
        makeUser({ id: SONG_ONE, email: "gone@example.com" }),
      ],
      [
        makeIdentity({ provider: "apple" }),
        makeIdentity({ provider: "phone" }),
        makeIdentity({ provider: "apple" }),
        makeIdentity({ user_id: SONG_ONE }),
        makeIdentity({ user_id: SONG_TWO }),
      ],
      migrated,
      NOW,
    );

    expect(result.rows).toEqual([]);
    expect(result.skipped).toEqual({
      "unsupported provider: apple": 2,
      "unsupported provider: phone": 1,
      "user not migrated": 2,
    });
  });

  it("should add a credential account for a user with a hash and no email identity", () => {
    const result = mapAccounts(
      [makeUser()],
      [makeIdentity({ provider: "github", provider_id: "777", identity_data: { sub: "777" } })],
      migrated,
      NOW,
    );

    expect(result.rows.map((row) => row.providerId).sort()).toEqual(["credential", "github"]);
    expect(result.rows.find((row) => row.providerId === "credential")).toMatchObject({
      id: uuidV5(`account:${USER_ONE}:credential`),
      accountId: USER_ONE,
      password: BCRYPT_HASH,
    });
    expect(result.synthesizedCredential).toBe(1);
  });

  it("should not add a credential account for a skipped user or a user with no hash", () => {
    const result = mapAccounts(
      [makeUser({ id: SONG_ONE }), makeUser({ id: USER_TWO, encrypted_password: null })],
      [],
      migrated,
      NOW,
    );

    expect(result.rows).toEqual([]);
    expect(result.synthesizedCredential).toBe(0);
  });

  it("should produce the same ids on every run and collapse a repeated identity", () => {
    const identities = [
      makeIdentity(),
      makeIdentity({ id: "1d000000-0000-4000-8000-000000000002" }),
    ];
    const first = mapAccounts([makeUser()], identities, migrated, NOW);
    const second = mapAccounts([makeUser()], identities, migrated, NOW);

    expect(first.rows).toHaveLength(1);
    expect(first.skipped).toEqual({ "duplicate identity": 1 });
    expect(second.rows.map((row) => row.id)).toEqual(first.rows.map((row) => row.id));
  });

  it("should flag a copied hash that is not bcrypt", () => {
    const result = mapAccounts(
      [makeUser({ encrypted_password: "plain" })],
      [makeIdentity()],
      migrated,
      NOW,
    );

    expect(result.rows[0].password).toBe("plain");
    expect(result.nonBcryptHashUserIds).toEqual([USER_ONE]);
  });
});

describe("mapOrganizations", () => {
  it("should build the slug from the name plus the first 8 hex characters of the id", () => {
    const result = mapOrganizations([makeOrganization()], NOW);

    expect(result.rows).toEqual([
      {
        id: ORGANIZATION_ONE,
        name: "Grace Church",
        slug: "grace-church-11111111",
        createdAt: CREATED,
      },
    ]);
    expect(mapOrganizations([makeOrganization()], NOW).rows[0].slug).toBe(result.rows[0].slug);
  });

  it("should slugify accents, punctuation and names with no usable characters", () => {
    expect(slugify("  Café & Worship -- Team! ")).toBe("cafe-worship-team");
    expect(slugify("St. John's (East)")).toBe("st-john-s-east");
    expect(slugify("***")).toBe("organization");
  });

  it("should keep slugs unique when two organizations share a name and an id prefix", () => {
    const twin = "11111111-0000-4000-8000-00000000000f";
    const result = mapOrganizations([makeOrganization(), makeOrganization({ id: twin })], NOW);

    expect(result.rows.map((row) => row.slug)).toEqual([
      "grace-church-11111111",
      "grace-church-1111111100004000800000000000000f",
    ]);
  });
});

describe("mapMembers", () => {
  const migrated = new Set([USER_ONE, USER_TWO]);

  it("should map the three known roles and turn unknown ones into member", () => {
    expect(mapRole("owner")).toEqual({ role: "owner", known: true });
    expect(mapRole(" Admin ")).toEqual({ role: "admin", known: true });
    expect(mapRole("member")).toEqual({ role: "member", known: true });
    expect(mapRole("editor")).toEqual({ role: "member", known: false });
    expect(mapRole(null)).toEqual({ role: "member", known: false });
  });

  it("should keep the membership id and count unknown roles", () => {
    const result = mapMembers(
      [makeMembership({ user_id: USER_TWO, role: "viewer" })],
      [makeOrganization({ owner_id: SONG_ONE })],
      migrated,
      NOW,
    );

    expect(result.rows).toEqual([
      {
        id: "b0000000-0000-4000-8000-000000000001",
        organizationId: ORGANIZATION_ONE,
        userId: USER_TWO,
        role: "member",
        createdAt: CREATED,
      },
    ]);
    expect(result.unknownRoles).toEqual(["viewer"]);
    expect(result.unknownRoleRows).toBe(1);
  });

  it("should upgrade the owner's existing membership to owner", () => {
    const result = mapMembers(
      [makeMembership({ role: "admin" })],
      [makeOrganization()],
      migrated,
      NOW,
    );

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      id: "b0000000-0000-4000-8000-000000000001",
      role: "owner",
    });
    expect(result.ownersUpgraded).toBe(1);
    expect(result.ownersInserted).toBe(0);
    expect(result.owners).toEqual([{ organizationId: ORGANIZATION_ONE, userId: USER_ONE }]);
  });

  it("should insert an owner row with a repeatable id when the owner has no membership", () => {
    const first = mapMembers([], [makeOrganization()], migrated, NOW);
    const second = mapMembers([], [makeOrganization()], migrated, NOW);

    expect(first.rows).toEqual([
      {
        id: uuidV5(`member:${ORGANIZATION_ONE}:${USER_ONE}`),
        organizationId: ORGANIZATION_ONE,
        userId: USER_ONE,
        role: "owner",
        createdAt: CREATED,
      },
    ]);
    expect(first.ownersInserted).toBe(1);
    expect(second.rows[0].id).toBe(first.rows[0].id);
  });

  it("should leave an owner row untouched and report nothing when it is already owner", () => {
    const result = mapMembers(
      [makeMembership({ role: "owner" })],
      [makeOrganization()],
      migrated,
      NOW,
    );

    expect(result.ownersUpgraded).toBe(0);
    expect(result.ownersInserted).toBe(0);
    expect(result.ownerlessOrganizationIds).toEqual([]);
  });

  it("should skip rows for skipped users, missing organizations and repeated pairs", () => {
    const result = mapMembers(
      [
        makeMembership({ user_id: SONG_ONE }),
        makeMembership({ organization_id: ORGANIZATION_TWO }),
        makeMembership({ user_id: USER_TWO }),
        makeMembership({ id: "b0000000-0000-4000-8000-000000000009", user_id: USER_TWO }),
      ],
      [makeOrganization()],
      migrated,
      NOW,
    );

    expect(result.skipped).toEqual({
      "user not migrated": 1,
      "organization missing": 1,
      "duplicate membership": 1,
    });
    expect(result.rows.map((row) => row.userId).sort()).toEqual([USER_ONE, USER_TWO]);
  });

  it("should list an organization whose owner was not migrated instead of inventing an owner", () => {
    const result = mapMembers([], [makeOrganization({ owner_id: SONG_ONE })], migrated, NOW);

    expect(result.rows).toEqual([]);
    expect(result.ownerlessOrganizationIds).toEqual([ORGANIZATION_ONE]);
    expect(result.owners).toEqual([]);
  });
});

describe("mapSongs", () => {
  const organizations = new Set([ORGANIZATION_ONE]);

  it("should copy the scalar columns and turn a null artist into an empty string", () => {
    const sections = [{ id: "one", type: "verse" }];
    const result = mapSongs(
      [makeSong({ artist: null, notes: "Slow", default_section_order: sections })],
      organizations,
      NOW,
    );

    expect(result.rows).toEqual([
      {
        id: SONG_ONE,
        organizationId: ORGANIZATION_ONE,
        title: "Doxology",
        artist: "",
        notes: "Slow",
        defaultSectionOrder: sections,
        createdAt: CREATED,
        updatedAt: UPDATED,
      },
    ]);
  });

  it("should skip songs of a missing organization and count a section order that is not an array", () => {
    const result = mapSongs(
      [
        makeSong({ organization_id: ORGANIZATION_TWO }),
        makeSong({ id: SONG_TWO, default_section_order: { broken: true } }),
      ],
      organizations,
      NOW,
    );

    expect(result.skipped).toEqual({ "organization missing": 1 });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].defaultSectionOrder).toBeNull();
    expect(result.invalidSectionOrder).toBe(1);
  });
});

describe("mapSongFiles", () => {
  const songs = new Set([SONG_ONE, SONG_TWO]);
  const entry = {
    id: FILE_ONE,
    name: "chart.pdf",
    path: "org/1700-chart.pdf",
    type: "application/pdf",
    size: 2048,
    createdAt: "2025-03-01T00:00:00.000Z",
    updatedAt: "2025-03-02T00:00:00.000Z",
  };

  it("should map a legacy files entry with no musical key and its array index as position", () => {
    const second = {
      ...entry,
      id: "0f000000-0000-4000-8000-000000000002",
      path: "org/1701-other.pdf",
    };
    const result = mapSongFiles([makeSong({ files: [entry, second] })], songs, NOW);

    expect(result.rows).toEqual([
      {
        id: FILE_ONE,
        songId: SONG_ONE,
        musicalKey: null,
        name: "chart.pdf",
        path: "org/1700-chart.pdf",
        contentType: "application/pdf",
        size: 2048,
        position: 0,
        createdAt: new Date("2025-03-01T00:00:00.000Z"),
        updatedAt: new Date("2025-03-02T00:00:00.000Z"),
      },
      expect.objectContaining({ path: "org/1701-other.pdf", position: 1, musicalKey: null }),
    ]);
    expect(result.sourceEntries).toBe(2);
  });

  it("should use the object key as the musical key for keyed files", () => {
    const result = mapSongFiles(
      [
        makeSong({
          keyed_files: {
            "F#": [{ name: "a.pdf", path: "org/song/F#/a.pdf" }],
            Bb: [
              { name: "b.pdf", path: "org/song/Bb/b.pdf" },
              { name: "c.pdf", path: "org/song/Bb/c.pdf" },
            ],
          },
        }),
      ],
      songs,
      NOW,
    );

    expect(result.rows.map((row) => [row.musicalKey, row.position, row.path])).toEqual([
      ["F#", 0, "org/song/F#/a.pdf"],
      ["Bb", 0, "org/song/Bb/b.pdf"],
      ["Bb", 1, "org/song/Bb/c.pdf"],
    ]);
  });

  it("should fill in what a keyed entry lacks: derived id, song timestamps, zero size, type by extension", () => {
    const first = mapSongFiles(
      [makeSong({ keyed_files: { G: [{ path: "org/song/G/Lead Sheet.PNG" }] } })],
      songs,
      NOW,
    );
    const second = mapSongFiles(
      [makeSong({ keyed_files: { G: [{ path: "org/song/G/Lead Sheet.PNG" }] } })],
      songs,
      NOW,
    );

    expect(first.rows).toEqual([
      {
        id: uuidV5("song-file:org/song/G/Lead Sheet.PNG"),
        songId: SONG_ONE,
        musicalKey: "G",
        name: "Lead Sheet.PNG",
        path: "org/song/G/Lead Sheet.PNG",
        contentType: "image/png",
        size: 0,
        position: 0,
        createdAt: CREATED,
        updatedAt: UPDATED,
      },
    ]);
    expect(second.rows[0].id).toBe(first.rows[0].id);
  });

  it("should pick the content type by extension and fall back to octet-stream", () => {
    expect(contentTypeFromPath("a/b.pdf")).toBe("application/pdf");
    expect(contentTypeFromPath("a/b.png")).toBe("image/png");
    expect(contentTypeFromPath("a/b.jpg")).toBe("image/jpeg");
    expect(contentTypeFromPath("a/b.JPEG")).toBe("image/jpeg");
    expect(contentTypeFromPath("a/b.webp")).toBe("image/webp");
    expect(contentTypeFromPath("a/b.gif")).toBe("image/gif");
    expect(contentTypeFromPath("a/b.docx")).toBe("application/octet-stream");
    expect(contentTypeFromPath("a/no-extension")).toBe("application/octet-stream");
  });

  it("should fall back to the song timestamps and zero when the entry values are invalid", () => {
    const result = mapSongFiles(
      [makeSong({ files: [{ ...entry, size: "big", createdAt: "yesterday", updatedAt: null }] })],
      songs,
      NOW,
    );

    expect(result.rows[0]).toMatchObject({ size: 0, createdAt: CREATED, updatedAt: UPDATED });
  });

  it("should derive the id from the path when the entry id is not a UUID or is already used", () => {
    const result = mapSongFiles(
      [
        makeSong({
          files: [
            { ...entry, id: "1700000000000-abc", path: "org/a.pdf" },
            { ...entry, path: "org/b.pdf" },
            { ...entry, path: "org/c.pdf" },
          ],
        }),
      ],
      songs,
      NOW,
    );

    expect(result.rows.map((row) => row.id)).toEqual([
      uuidV5("song-file:org/a.pdf"),
      FILE_ONE,
      uuidV5("song-file:org/c.pdf"),
    ]);
  });

  it("should keep the first row for a repeated path, across songs too, and report the rest", () => {
    const result = mapSongFiles(
      [
        makeSong({ files: [entry, entry] }),
        makeSong({
          id: SONG_TWO,
          files: [{ ...entry, id: "0f000000-0000-4000-8000-000000000003" }],
        }),
      ],
      songs,
      NOW,
    );

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ songId: SONG_ONE, position: 0 });
    expect(result.skipped).toEqual({ "duplicate path": 2 });
    expect(result.duplicates).toEqual([
      { path: entry.path, songId: SONG_ONE },
      { path: entry.path, songId: SONG_TWO },
    ]);
  });

  it("should store entries under the legacy default key without a musical key", () => {
    const result = mapSongFiles(
      [makeSong({ files: [entry], keyed_files: { default: [entry] } })],
      songs,
      NOW,
    );

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].musicalKey).toBeNull();
    expect(result.skipped).toEqual({ "duplicate path": 1 });
    expect(result.defaultKeyEntries).toBe(1);
  });

  it("should keep the musical key when a path is listed both with and without one", () => {
    const result = mapSongFiles(
      [makeSong({ files: [entry], keyed_files: { A: [entry] } })],
      songs,
      NOW,
    );

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].musicalKey).toBe("A");
  });

  it("should skip and count malformed entries and containers", () => {
    const result = mapSongFiles(
      [
        makeSong({
          files: [
            null,
            "just text",
            42,
            ["nested"],
            { name: "no-path.pdf" },
            { path: "" },
            { path: 7 },
          ],
          keyed_files: { G: "not-an-array", A: [{ path: "org/ok.pdf" }] },
        }),
        makeSong({ id: SONG_TWO, files: "oops", keyed_files: ["wrong"] }),
      ],
      songs,
      NOW,
    );

    expect(result.rows.map((row) => row.path)).toEqual(["org/ok.pdf"]);
    expect(result.skipped).toEqual({
      "entry is not an object": 4,
      "missing path": 3,
      "keyed_files value is not an array": 1,
      "files is not an array": 1,
      "keyed_files is not an object": 1,
    });
    expect(result.sourceEntries).toBe(11);
  });

  it("should read an entry that was stored as a JSON string", () => {
    const result = mapSongFiles([makeSong({ files: [JSON.stringify(entry)] })], songs, NOW);

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ id: FILE_ONE, path: entry.path });
  });

  it("should ignore the files of a song that was not migrated and tolerate null columns", () => {
    const result = mapSongFiles(
      [makeSong({ id: SETLIST_ONE, files: [entry] }), makeSong({ files: null, keyed_files: null })],
      songs,
      NOW,
    );

    expect(result.rows).toEqual([]);
    expect(result.skipped).toEqual({});
    expect(result.sourceEntries).toBe(0);
  });
});

describe("mapSetlists and mapSetlistSongs", () => {
  it("should copy setlists and skip those of a missing organization", () => {
    const date = new Date("2025-06-01T15:00:00Z");
    const setlist = {
      id: SETLIST_ONE,
      organization_id: ORGANIZATION_ONE,
      name: "Sunday",
      date,
      created_at: CREATED,
      updated_at: UPDATED,
    };
    const result = mapSetlists(
      [
        setlist,
        { ...setlist, id: SONG_ONE, organization_id: ORGANIZATION_TWO },
        { ...setlist, id: SONG_TWO, date: null },
      ],
      new Set([ORGANIZATION_ONE]),
      NOW,
    );

    expect(result.rows).toEqual([
      {
        id: SETLIST_ONE,
        organizationId: ORGANIZATION_ONE,
        name: "Sunday",
        date,
        createdAt: CREATED,
        updatedAt: UPDATED,
      },
    ]);
    expect(result.skipped).toEqual({ "organization missing": 1, "invalid date": 1 });
  });

  it("should rename order, key and section_order and keep the same song twice", () => {
    const sections = [{ id: "one", type: "chorus" }];
    const result = mapSetlistSongs(
      [
        makeSetlistSong(),
        makeSetlistSong({
          id: "e0000000-0000-4000-8000-000000000002",
          order: 1,
          key: null,
          notes: "Repeat",
          section_order: sections,
        }),
      ],
      new Set([SETLIST_ONE]),
      new Set([SONG_ONE]),
      NOW,
    );

    expect(result.rows).toEqual([
      {
        id: "e0000000-0000-4000-8000-000000000001",
        setlistId: SETLIST_ONE,
        songId: SONG_ONE,
        position: 0,
        musicalKey: "G",
        notes: null,
        sectionOrder: null,
        createdAt: CREATED,
      },
      {
        id: "e0000000-0000-4000-8000-000000000002",
        setlistId: SETLIST_ONE,
        songId: SONG_ONE,
        position: 1,
        musicalKey: null,
        notes: "Repeat",
        sectionOrder: sections,
        createdAt: CREATED,
      },
    ]);
  });

  it("should skip and count entries whose setlist or song is missing", () => {
    const result = mapSetlistSongs(
      [makeSetlistSong({ song_id: SONG_TWO }), makeSetlistSong({ setlist_id: SONG_TWO })],
      new Set([SETLIST_ONE]),
      new Set([SONG_ONE]),
      NOW,
    );

    expect(result.rows).toEqual([]);
    expect(result.skipped).toEqual({ "song missing": 1, "setlist missing": 1 });
  });
});

describe("mapUserSettings", () => {
  const users = new Set([USER_ONE]);
  const songs = new Set([SONG_ONE, SONG_TWO]);

  it("should key the row by user id and drop the old id", () => {
    const result = mapUserSettings(
      [makeSettings({ one_touch_songs: { songIds: [SONG_ONE] } })],
      users,
      songs,
      NOW,
    );

    expect(result.rows).toEqual([
      {
        userId: USER_ONE,
        oneTouchSongs: { songIds: [SONG_ONE] },
        createdAt: CREATED,
        updatedAt: UPDATED,
      },
    ]);
  });

  it("should keep the most recently updated row when a user has several, whatever the order", () => {
    const older = makeSettings({ one_touch_songs: { songIds: [SONG_ONE] }, updated_at: CREATED });
    const newer = makeSettings({ one_touch_songs: { songIds: [SONG_TWO] }, updated_at: UPDATED });
    const forwards = mapUserSettings([older, newer], users, songs, NOW);
    const backwards = mapUserSettings([newer, older], users, songs, NOW);

    expect(forwards.rows[0].oneTouchSongs).toEqual({ songIds: [SONG_TWO] });
    expect(backwards.rows[0].oneTouchSongs).toEqual({ songIds: [SONG_TWO] });
    expect(forwards.skipped).toEqual({ "older duplicate": 1 });
    expect(backwards.skipped).toEqual({ "older duplicate": 1 });
  });

  it("should skip settings of users that were not migrated", () => {
    const result = mapUserSettings([makeSettings({ user_id: USER_TWO })], users, songs, NOW);

    expect(result.rows).toEqual([]);
    expect(result.skipped).toEqual({ "user not migrated": 1 });
  });

  it("should normalize one-touch songs to songIds, dropping unknown, repeated and non-string ids", () => {
    const missing = "c0000000-0000-4000-8000-00000000dead";

    expect(
      normalizeOneTouchSongs({ songIds: [SONG_ONE, missing, SONG_ONE, 5, SONG_TWO] }, songs),
    ).toEqual({
      oneTouchSongs: { songIds: [SONG_ONE, SONG_TWO] },
      dropped: 3,
    });
    expect(normalizeOneTouchSongs([SONG_TWO.toUpperCase()], songs).oneTouchSongs).toEqual({
      songIds: [SONG_TWO],
    });
    expect(normalizeOneTouchSongs(null, songs).oneTouchSongs).toEqual({ songIds: [] });
    expect(normalizeOneTouchSongs("garbage", songs).oneTouchSongs).toEqual({ songIds: [] });
    expect(normalizeOneTouchSongs({ songIds: "nope" }, songs).oneTouchSongs).toEqual({
      songIds: [],
    });
  });
});

describe("mapJoinCodes", () => {
  const organizations = new Set([ORGANIZATION_ONE]);
  const users = new Set([USER_ONE, USER_TWO]);

  it("should copy used and unused codes without the used_by name and email", () => {
    const usedAt = new Date("2025-04-01T00:00:00Z");
    const used = {
      ...makeJoinCode({
        id: "f0000000-0000-4000-8000-000000000002",
        code: "USED0001",
        used_at: usedAt,
        used_by: USER_TWO,
      }),
      used_by_name: "Two",
      used_by_email: "two@example.com",
    };
    const result = mapJoinCodes([makeJoinCode(), used], organizations, users, NOW);

    expect(result.rows).toEqual([
      {
        id: "f0000000-0000-4000-8000-000000000001",
        code: "ABCD1234",
        organizationId: ORGANIZATION_ONE,
        createdBy: USER_ONE,
        expiresAt: new Date("2999-01-01T00:00:00Z"),
        usedAt: null,
        usedBy: null,
        createdAt: CREATED,
      },
      {
        id: "f0000000-0000-4000-8000-000000000002",
        code: "USED0001",
        organizationId: ORGANIZATION_ONE,
        createdBy: USER_ONE,
        expiresAt: new Date("2999-01-01T00:00:00Z"),
        usedAt,
        usedBy: USER_TWO,
        createdAt: CREATED,
      },
    ]);
    expect(result.usedByCleared).toBe(0);
  });

  it("should clear used_by when that user was skipped but keep used_at", () => {
    const usedAt = new Date("2025-04-01T00:00:00Z");
    const result = mapJoinCodes(
      [makeJoinCode({ used_at: usedAt, used_by: SONG_ONE })],
      organizations,
      users,
      NOW,
    );

    expect(result.rows[0]).toMatchObject({ usedBy: null, usedAt });
    expect(result.usedByCleared).toBe(1);
  });

  it("should skip codes whose organization or creator is missing, and repeated codes", () => {
    const result = mapJoinCodes(
      [
        makeJoinCode(),
        makeJoinCode({
          id: "f0000000-0000-4000-8000-000000000002",
          code: "NOORG001",
          organization_id: ORGANIZATION_TWO,
        }),
        makeJoinCode({
          id: "f0000000-0000-4000-8000-000000000003",
          code: "NOUSER01",
          created_by: SONG_ONE,
        }),
        makeJoinCode({ id: "f0000000-0000-4000-8000-000000000004" }),
      ],
      organizations,
      users,
      NOW,
    );

    expect(result.rows.map((row) => row.code)).toEqual(["ABCD1234"]);
    expect(result.skipped).toEqual({
      "organization missing": 1,
      "creator not migrated": 1,
      "duplicate code": 1,
    });
  });
});

describe("buildMigrationPlan", () => {
  it("should account for every source row as mapped or skipped", () => {
    const plan = buildMigrationPlan(
      {
        users: [makeUser(), makeUser({ id: USER_TWO, email: null })],
        identities: [
          makeIdentity(),
          makeIdentity({ user_id: USER_TWO }),
          makeIdentity({ provider: "apple" }),
        ],
        organizations: [makeOrganization()],
        memberships: [makeMembership({ user_id: USER_TWO })],
        songs: [
          makeSong({ files: [{ path: "org/a.pdf" }, "broken"] }),
          makeSong({ id: SONG_TWO, organization_id: ORGANIZATION_TWO }),
        ],
        setlists: [],
        setlistSongs: [makeSetlistSong()],
        userSettings: [makeSettings(), makeSettings(), makeSettings({ user_id: USER_TWO })],
        joinCodes: [makeJoinCode(), makeJoinCode({ created_by: USER_TWO })],
      },
      NOW,
    );

    expect(checkAccounting(plan.tables)).toEqual([]);
    expect(plan.tables.member).toMatchObject({ source: 1, derived: 1, mapped: 1 });
    expect(plan.owners).toEqual([{ organizationId: ORGANIZATION_ONE, userId: USER_ONE }]);
  });

  it("should flag a table whose counts do not add up", () => {
    const plan = buildMigrationPlan(
      {
        users: [makeUser()],
        identities: [],
        organizations: [],
        memberships: [],
        songs: [],
        setlists: [],
        setlistSongs: [],
        userSettings: [],
        joinCodes: [],
      },
      NOW,
    );

    plan.tables.user.mapped = 0;

    expect(checkAccounting(plan.tables)).toEqual([
      "user: 1 source + 0 derived rows, but 0 are mapped or skipped",
    ]);
  });
});
