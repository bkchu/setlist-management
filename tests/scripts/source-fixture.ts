import { PGlite } from "@electric-sql/pglite";
import bcrypt from "bcryptjs";

type Wrap = (placeholder: string) => string;

const ADA_PASSWORD = "ada-secret-pass";
const HAL_PASSWORD = "hal-secret-pass";

const USER_IDS = {
  ada: "a0000000-0000-4000-8000-000000000001",
  ben: "a0000000-0000-4000-8000-000000000002",
  del: "a0000000-0000-4000-8000-000000000003",
  gia: "a0000000-0000-4000-8000-000000000004",
  hal: "a0000000-0000-4000-8000-000000000005",
  anonymous: "a0000000-0000-4000-8000-000000000006",
};

const ORGANIZATION_IDS = {
  grace: "11111111-0000-4000-8000-000000000001",
  cafe: "22222222-0000-4000-8000-000000000002",
  missing: "99999999-0000-4000-8000-000000000009",
};

const MEMBERSHIP_IDS = {
  ben: "b0000000-0000-4000-8000-000000000001",
  del: "b0000000-0000-4000-8000-000000000002",
  gia: "b0000000-0000-4000-8000-000000000003",
  hal: "b0000000-0000-4000-8000-000000000004",
  orphan: "b0000000-0000-4000-8000-000000000005",
};

const SONG_IDS = {
  faithfulness: "c0000000-0000-4000-8000-000000000001",
  doxology: "c0000000-0000-4000-8000-000000000002",
  missing: "c0000000-0000-4000-8000-000000000009",
};

const SETLIST_ID = "d0000000-0000-4000-8000-000000000001";

const SETLIST_SONG_IDS = {
  first: "e0000000-0000-4000-8000-000000000001",
  second: "e0000000-0000-4000-8000-000000000002",
  orphan: "e0000000-0000-4000-8000-000000000003",
};

const JOIN_CODE_IDS = {
  unused: "f0000000-0000-4000-8000-000000000001",
  usedByBen: "f0000000-0000-4000-8000-000000000002",
  usedByDel: "f0000000-0000-4000-8000-000000000003",
  createdByDel: "f0000000-0000-4000-8000-000000000004",
};

const LEGACY_FILE_ID = "0f000000-0000-4000-8000-000000000001";
const LEGACY_FILE_PATH = `${ORGANIZATION_IDS.grace}/1700000000000-chart.pdf`;
const KEYED_FILE_PATH = `${ORGANIZATION_IDS.grace}/${SONG_IDS.faithfulness}/G/chart in G.png`;

const SCHEMA_SQL = `
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (
    id uuid PRIMARY KEY, email text, encrypted_password text, email_confirmed_at timestamptz,
    raw_user_meta_data jsonb, created_at timestamptz, updated_at timestamptz,
    deleted_at timestamptz, banned_until timestamptz
  );
  CREATE TABLE auth.identities (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, provider text NOT NULL,
    provider_id text NOT NULL, identity_data jsonb NOT NULL, created_at timestamptz, updated_at timestamptz
  );
  CREATE TABLE public.organizations (
    id uuid PRIMARY KEY, name text NOT NULL, owner_id uuid NOT NULL,
    created_at timestamptz, updated_at timestamptz
  );
  CREATE TABLE public.user_organizations (
    id uuid PRIMARY KEY, user_id uuid NOT NULL, organization_id uuid NOT NULL,
    role text NOT NULL DEFAULT 'member', created_at timestamptz
  );
  CREATE TABLE public.songs (
    id uuid PRIMARY KEY, organization_id uuid NOT NULL, title text NOT NULL, artist text, notes text,
    files jsonb[], keyed_files jsonb DEFAULT '{}', default_section_order jsonb,
    created_at timestamptz, updated_at timestamptz
  );
  CREATE TABLE public.setlists (
    id uuid PRIMARY KEY, organization_id uuid NOT NULL, name text NOT NULL, date timestamptz NOT NULL,
    created_at timestamptz, updated_at timestamptz
  );
  CREATE TABLE public.setlist_songs (
    id uuid PRIMARY KEY, setlist_id uuid NOT NULL, song_id uuid NOT NULL, "order" integer NOT NULL,
    key text, notes text, section_order jsonb, created_at timestamptz
  );
  CREATE TABLE public.song_keys (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), song_id uuid NOT NULL, setlist_id uuid NOT NULL,
    key text NOT NULL, played_at timestamptz
  );
  CREATE TABLE public.user_settings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, one_touch_songs jsonb NOT NULL,
    created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL
  );
  CREATE TABLE public.join_codes (
    id uuid PRIMARY KEY, code text NOT NULL UNIQUE, organization_id uuid NOT NULL, created_by uuid NOT NULL,
    expires_at timestamptz NOT NULL, used_at timestamptz, used_by uuid, used_by_name text,
    used_by_email text, created_at timestamptz
  );
`;

const asJson: Wrap = (placeholder) => `${placeholder}::jsonb`;
const asJsonArray: Wrap = (placeholder) =>
  `ARRAY(SELECT jsonb_array_elements(${placeholder}::jsonb))`;

function day(dayOfMonth: number): Date {
  return new Date(Date.UTC(2025, 0, dayOfMonth, 12));
}

async function insertRow(
  source: PGlite,
  table: string,
  row: Record<string, unknown>,
  wraps: Record<string, Wrap> = {},
) {
  const columns = Object.keys(row);
  const placeholders = columns.map((column, index) => {
    const placeholder = `$${index + 1}`;

    return wraps[column] ? wraps[column](placeholder) : placeholder;
  });
  const values = columns.map((column) =>
    wraps[column] && row[column] !== null ? JSON.stringify(row[column]) : row[column],
  );

  await source.query(
    `INSERT INTO ${table} (${columns.map((column) => `"${column}"`).join(", ")}) VALUES (${placeholders.join(", ")})`,
    values,
  );
}

async function insertUsers(source: PGlite) {
  const adaHash = await bcrypt.hash(ADA_PASSWORD, 4);
  const halHash = await bcrypt.hash(HAL_PASSWORD, 4);
  const users = [
    {
      id: USER_IDS.ada,
      email: "Ada@Example.com",
      encrypted_password: adaHash,
      email_confirmed_at: day(1),
      raw_user_meta_data: { name: "Ada Owner" },
      created_at: day(1),
    },
    {
      id: USER_IDS.ben,
      email: "ben@example.com",
      encrypted_password: adaHash,
      email_confirmed_at: day(2),
      raw_user_meta_data: {},
      created_at: day(2),
    },
    {
      id: USER_IDS.del,
      email: "del@example.com",
      encrypted_password: adaHash,
      email_confirmed_at: day(3),
      raw_user_meta_data: { name: "Del Deleted" },
      created_at: day(3),
      deleted_at: day(20),
    },
    {
      id: USER_IDS.gia,
      email: "gia@example.com",
      encrypted_password: null,
      email_confirmed_at: day(4),
      raw_user_meta_data: { full_name: "Gia Google", avatar_url: "https://img.example/gia.png" },
      created_at: day(4),
    },
    {
      id: USER_IDS.hal,
      email: "hal@example.com",
      encrypted_password: halHash,
      email_confirmed_at: null,
      raw_user_meta_data: { name: "Hal Hub" },
      created_at: day(5),
      banned_until: new Date("2999-01-01T00:00:00Z"),
    },
    {
      id: USER_IDS.anonymous,
      email: null,
      encrypted_password: null,
      email_confirmed_at: null,
      raw_user_meta_data: {},
      created_at: day(6),
    },
  ];

  for (const user of users) {
    await insertRow(
      source,
      "auth.users",
      { ...user, updated_at: day(10) },
      { raw_user_meta_data: asJson },
    );
  }
}

async function insertIdentities(source: PGlite) {
  const identities = [
    { user_id: USER_IDS.ada, provider: "email", provider_id: USER_IDS.ada, sub: USER_IDS.ada },
    { user_id: USER_IDS.ben, provider: "email", provider_id: USER_IDS.ben, sub: USER_IDS.ben },
    { user_id: USER_IDS.del, provider: "email", provider_id: USER_IDS.del, sub: USER_IDS.del },
    {
      user_id: USER_IDS.gia,
      provider: "google",
      provider_id: "google-sub-gia",
      sub: "google-sub-gia",
    },
    {
      user_id: USER_IDS.gia,
      provider: "apple",
      provider_id: "apple-sub-gia",
      sub: "apple-sub-gia",
    },
    { user_id: USER_IDS.hal, provider: "github", provider_id: "424242", sub: "424242" },
  ];

  for (const [index, identity] of identities.entries()) {
    await insertRow(
      source,
      "auth.identities",
      {
        user_id: identity.user_id,
        provider: identity.provider,
        provider_id: identity.provider_id,
        identity_data: { sub: identity.sub },
        created_at: day(index + 1),
        updated_at: day(index + 1),
      },
      { identity_data: asJson },
    );
  }
}

async function insertOrganizations(source: PGlite) {
  const organizations = [
    {
      id: ORGANIZATION_IDS.grace,
      name: "Grace Church",
      owner_id: USER_IDS.ada,
      created_at: day(1),
    },
    {
      id: ORGANIZATION_IDS.cafe,
      name: "Café Worship Team",
      owner_id: USER_IDS.hal,
      created_at: day(5),
    },
  ];
  const memberships = [
    {
      id: MEMBERSHIP_IDS.ben,
      user_id: USER_IDS.ben,
      organization_id: ORGANIZATION_IDS.grace,
      role: "member",
    },
    {
      id: MEMBERSHIP_IDS.del,
      user_id: USER_IDS.del,
      organization_id: ORGANIZATION_IDS.grace,
      role: "member",
    },
    {
      id: MEMBERSHIP_IDS.gia,
      user_id: USER_IDS.gia,
      organization_id: ORGANIZATION_IDS.grace,
      role: "editor",
    },
    {
      id: MEMBERSHIP_IDS.hal,
      user_id: USER_IDS.hal,
      organization_id: ORGANIZATION_IDS.cafe,
      role: "member",
    },
    {
      id: MEMBERSHIP_IDS.orphan,
      user_id: USER_IDS.ben,
      organization_id: ORGANIZATION_IDS.missing,
      role: "member",
    },
  ];

  for (const organization of organizations) {
    await insertRow(source, "public.organizations", { ...organization, updated_at: day(10) });
  }

  for (const [index, membership] of memberships.entries()) {
    await insertRow(source, "public.user_organizations", {
      ...membership,
      created_at: day(index + 6),
    });
  }
}

async function insertSongs(source: PGlite) {
  const legacyFile = {
    id: LEGACY_FILE_ID,
    name: "chart.pdf",
    path: LEGACY_FILE_PATH,
    type: "application/pdf",
    size: 1234,
    createdAt: "2025-05-01T10:00:00.000Z",
    updatedAt: "2025-05-02T10:00:00.000Z",
  };

  await insertRow(
    source,
    "public.songs",
    {
      id: SONG_IDS.faithfulness,
      organization_id: ORGANIZATION_IDS.grace,
      title: "Great Is Thy Faithfulness",
      artist: "Thomas Chisholm",
      notes: "Start soft",
      files: [legacyFile, "not-an-object"],
      keyed_files: {
        default: [legacyFile],
        G: [{ name: "chart in G.png", path: KEYED_FILE_PATH, size: 99, type: "" }],
        "F#": [{ name: "no-path.pdf" }],
      },
      default_section_order: [{ id: "one", type: "verse" }],
      created_at: day(7),
      updated_at: day(8),
    },
    { files: asJsonArray, keyed_files: asJson, default_section_order: asJson },
  );
  await insertRow(source, "public.songs", {
    id: SONG_IDS.doxology,
    organization_id: ORGANIZATION_IDS.cafe,
    title: "Doxology",
    artist: null,
    created_at: day(9),
    updated_at: day(9),
  });
}

async function insertSetlists(source: PGlite) {
  const entries = [
    {
      id: SETLIST_SONG_IDS.first,
      song_id: SONG_IDS.faithfulness,
      order: 0,
      key: "G",
      section_order: null,
    },
    {
      id: SETLIST_SONG_IDS.second,
      song_id: SONG_IDS.faithfulness,
      order: 1,
      key: "A",
      section_order: [{ id: "two", type: "chorus" }],
    },
    {
      id: SETLIST_SONG_IDS.orphan,
      song_id: SONG_IDS.missing,
      order: 2,
      key: null,
      section_order: null,
    },
  ];

  await insertRow(source, "public.setlists", {
    id: SETLIST_ID,
    organization_id: ORGANIZATION_IDS.grace,
    name: "Sunday AM",
    date: new Date("2025-06-01T15:00:00Z"),
    created_at: day(11),
    updated_at: day(11),
  });

  for (const entry of entries) {
    await insertRow(
      source,
      "public.setlist_songs",
      { ...entry, setlist_id: SETLIST_ID, notes: null, created_at: day(11) },
      { section_order: asJson },
    );
  }

  await insertRow(source, "public.song_keys", {
    song_id: SONG_IDS.faithfulness,
    setlist_id: SETLIST_ID,
    key: "G",
    played_at: day(12),
  });
}

async function insertSettingsAndCodes(source: PGlite) {
  const settings = [
    // The row updated last was created first, so the pick cannot lean on read order.
    {
      user_id: USER_IDS.ben,
      songIds: [SONG_IDS.faithfulness, SONG_IDS.missing],
      created: day(1),
      updated: day(20),
    },
    { user_id: USER_IDS.ben, songIds: [SONG_IDS.doxology], created: day(2), updated: day(3) },
    { user_id: USER_IDS.del, songIds: [SONG_IDS.faithfulness], created: day(4), updated: day(4) },
  ];
  const expires = new Date("2999-01-01T00:00:00Z");
  const codes = [
    { id: JOIN_CODE_IDS.unused, code: "UNUSED01", created_by: USER_IDS.ada },
    {
      id: JOIN_CODE_IDS.usedByBen,
      code: "USEDBEN1",
      created_by: USER_IDS.ada,
      used_at: day(13),
      used_by: USER_IDS.ben,
      used_by_name: "Ben",
      used_by_email: "ben@example.com",
    },
    {
      id: JOIN_CODE_IDS.usedByDel,
      code: "USEDDEL1",
      created_by: USER_IDS.ada,
      used_at: day(14),
      used_by: USER_IDS.del,
      used_by_name: "Del Deleted",
      used_by_email: "del@example.com",
    },
    { id: JOIN_CODE_IDS.createdByDel, code: "BYDEL001", created_by: USER_IDS.del },
  ];

  for (const setting of settings) {
    await insertRow(
      source,
      "public.user_settings",
      {
        user_id: setting.user_id,
        one_touch_songs: { songIds: setting.songIds },
        created_at: setting.created,
        updated_at: setting.updated,
      },
      { one_touch_songs: asJson },
    );
  }

  for (const [index, code] of codes.entries()) {
    await insertRow(source, "public.join_codes", {
      ...code,
      organization_id: ORGANIZATION_IDS.grace,
      expires_at: expires,
      created_at: day(index + 12),
    });
  }
}

/** Builds an in-memory database shaped like the Supabase project, with one of every awkward case. */
async function createSourceFixture(): Promise<PGlite> {
  const source = new PGlite();

  await source.exec(SCHEMA_SQL);
  await insertUsers(source);
  await insertIdentities(source);
  await insertOrganizations(source);
  await insertSongs(source);
  await insertSetlists(source);
  await insertSettingsAndCodes(source);

  return source;
}

export {
  ADA_PASSWORD,
  createSourceFixture,
  HAL_PASSWORD,
  JOIN_CODE_IDS,
  KEYED_FILE_PATH,
  LEGACY_FILE_ID,
  LEGACY_FILE_PATH,
  MEMBERSHIP_IDS,
  ORGANIZATION_IDS,
  SETLIST_ID,
  SETLIST_SONG_IDS,
  SONG_IDS,
  USER_IDS,
};
