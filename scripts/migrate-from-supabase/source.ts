import pg from "pg";

type Timestamp = Date | string | null;

type SourceUser = {
  id: string;
  email: string | null;
  encrypted_password: string | null;
  email_confirmed_at: Timestamp;
  raw_user_meta_data: unknown;
  created_at: Timestamp;
  updated_at: Timestamp;
  deleted_at: Timestamp;
  banned_until: Timestamp;
};

type SourceIdentity = {
  id: string;
  user_id: string;
  provider: string | null;
  provider_id: string | null;
  identity_data: unknown;
  created_at: Timestamp;
  updated_at: Timestamp;
};

type SourceOrganization = {
  id: string;
  name: string;
  owner_id: string;
  created_at: Timestamp;
  updated_at: Timestamp;
};

type SourceMembership = {
  id: string;
  user_id: string;
  organization_id: string;
  role: string | null;
  created_at: Timestamp;
};

type SourceSong = {
  id: string;
  organization_id: string;
  title: string;
  artist: string | null;
  notes: string | null;
  files: unknown;
  keyed_files: unknown;
  default_section_order: unknown;
  created_at: Timestamp;
  updated_at: Timestamp;
};

type SourceSetlist = {
  id: string;
  organization_id: string;
  name: string;
  date: Timestamp;
  created_at: Timestamp;
  updated_at: Timestamp;
};

type SourceSetlistSong = {
  id: string;
  setlist_id: string;
  song_id: string;
  order: number;
  key: string | null;
  notes: string | null;
  section_order: unknown;
  created_at: Timestamp;
};

type SourceUserSettings = {
  id: string;
  user_id: string;
  one_touch_songs: unknown;
  created_at: Timestamp;
  updated_at: Timestamp;
};

type SourceJoinCode = {
  id: string;
  code: string;
  organization_id: string;
  created_by: string;
  expires_at: Timestamp;
  used_at: Timestamp;
  used_by: string | null;
  created_at: Timestamp;
};

type SourceData = {
  users: SourceUser[];
  identities: SourceIdentity[];
  organizations: SourceOrganization[];
  memberships: SourceMembership[];
  songs: SourceSong[];
  setlists: SourceSetlist[];
  setlistSongs: SourceSetlistSong[];
  userSettings: SourceUserSettings[];
  joinCodes: SourceJoinCode[];
};

type SourceReader = {
  query: <Row>(text: string) => Promise<Row[]>;
};

type SqlClient = {
  query: (text: string) => Promise<{ rows: unknown[] }>;
};

type SourceConnection = {
  reader: SourceReader;
  close: () => Promise<void>;
};

type PgSourceClient = SqlClient & {
  connect: () => Promise<unknown>;
  end: () => Promise<void>;
  on: (event: "error", listener: (error: Error) => void) => unknown;
};

const QUERIES = {
  users: `
    SELECT id, email, encrypted_password, email_confirmed_at, raw_user_meta_data,
           created_at, updated_at, deleted_at, banned_until
    FROM auth.users
    ORDER BY created_at, id`,
  identities: `
    SELECT id, user_id, provider, provider_id, identity_data, created_at, updated_at
    FROM auth.identities
    ORDER BY created_at, id`,
  organizations: `
    SELECT id, name, owner_id, created_at, updated_at
    FROM public.organizations
    ORDER BY created_at, id`,
  memberships: `
    SELECT id, user_id, organization_id, role, created_at
    FROM public.user_organizations
    ORDER BY created_at, id`,
  // to_jsonb turns the Postgres array into one JSON array, so both drivers hand back the same shape.
  songs: `
    SELECT id, organization_id, title, artist, notes, to_jsonb(files) AS files, keyed_files,
           default_section_order, created_at, updated_at
    FROM public.songs
    ORDER BY created_at, id`,
  setlists: `
    SELECT id, organization_id, name, date, created_at, updated_at
    FROM public.setlists
    ORDER BY created_at, id`,
  setlistSongs: `
    SELECT id, setlist_id, song_id, "order", key, notes, section_order, created_at
    FROM public.setlist_songs
    ORDER BY setlist_id, "order", id`,
  userSettings: `
    SELECT id, user_id, one_touch_songs, created_at, updated_at
    FROM public.user_settings
    ORDER BY created_at, id`,
  joinCodes: `
    SELECT id, code, organization_id, created_by, expires_at, used_at, used_by, created_at
    FROM public.join_codes
    ORDER BY created_at, id`,
} as const;

/**
 * Wraps a connection so every read runs in one read-only snapshot.
 * Postgres itself rejects a write on it, whatever SQL is sent.
 */
async function openReadOnlySource(client: SqlClient): Promise<SourceConnection> {
  await client.query("SET default_transaction_read_only = on");
  await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");

  return {
    reader: {
      query: async <Row>(text: string) => {
        const result = await client.query(text);

        return result.rows as Row[];
      },
    },
    close: async () => {
      await client.query("ROLLBACK");
    },
  };
}

/**
 * Connects the client and opens the read-only snapshot on it; `close` rolls back and disconnects once, however often it is called.
 * A socket error on an idle connection goes to `onError` instead of crashing the process.
 */
async function openPgSource(
  client: PgSourceClient,
  onError: (error: Error) => void = () => {},
): Promise<SourceConnection> {
  let closing: Promise<void> | undefined;

  // pg emits "error" on the client when an idle connection drops, and Node exits on an "error" event nobody listens to.
  client.on("error", onError);
  await client.connect();

  try {
    const connection = await openReadOnlySource({ query: (text) => client.query(text) });

    return {
      reader: connection.reader,
      close: () => {
        closing ??= connection.close().finally(() => client.end());

        return closing;
      },
    };
  } catch (error) {
    await client.end();

    throw error;
  }
}

/** Opens the Supabase database over `pg` in a read-only snapshot. */
function connectPgSource(
  connectionString: string,
  onError?: (error: Error) => void,
): Promise<SourceConnection> {
  return openPgSource(new pg.Client({ connectionString }), onError);
}

/** Reads every table the migration needs, failing on the first table or column that is not there. */
async function readSource(reader: SourceReader): Promise<SourceData> {
  return {
    users: await reader.query<SourceUser>(QUERIES.users),
    identities: await reader.query<SourceIdentity>(QUERIES.identities),
    organizations: await reader.query<SourceOrganization>(QUERIES.organizations),
    memberships: await reader.query<SourceMembership>(QUERIES.memberships),
    songs: await reader.query<SourceSong>(QUERIES.songs),
    setlists: await reader.query<SourceSetlist>(QUERIES.setlists),
    setlistSongs: await reader.query<SourceSetlistSong>(QUERIES.setlistSongs),
    userSettings: await reader.query<SourceUserSettings>(QUERIES.userSettings),
    joinCodes: await reader.query<SourceJoinCode>(QUERIES.joinCodes),
  };
}

export { connectPgSource, openPgSource, openReadOnlySource, readSource };
export type {
  PgSourceClient,
  SourceConnection,
  SourceData,
  SourceIdentity,
  SourceJoinCode,
  SourceMembership,
  SourceOrganization,
  SourceReader,
  SourceSetlist,
  SourceSetlistSong,
  SourceSong,
  SourceUser,
  SourceUserSettings,
  SqlClient,
  Timestamp,
};
