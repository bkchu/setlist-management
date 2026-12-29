import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Database, DatabaseOrTransaction, Transaction } from "@/db/client";
import { setlistSongs, setlists, songs, user } from "@/db/schema";
import type { KeyAuthor, SectionOrder, Setlist, SetlistSong, SongVideo } from "@/types";
import { isUuid, requireMembership, requireRowMembership } from "./access";
import type { Actor } from "./access";
import { ServiceError } from "./errors";
import { loadSongFileRows, toSong } from "./songs";
import type { SongFileRow, SongRow } from "./songs";

type SetlistRow = typeof setlists.$inferSelect;
type SetlistSongRow = typeof setlistSongs.$inferSelect;
type SetlistSongValues = Pick<
  SetlistSongRow,
  | "songId"
  | "position"
  | "musicalKey"
  | "notes"
  | "sectionOrder"
  | "youtubeId"
  | "youtubeStartSeconds"
>;

type KeySetValues = Pick<SetlistSongRow, "previousKey" | "keySetBy" | "keySetAt">;

type CreateSetlistInput = { name: string; date: string; organizationId: string };
type SetlistSongInput = {
  id?: string;
  songId: string;
  order?: number;
  key?: string | null;
  notes?: string | null;
  sectionOrder?: SectionOrder | null;
  video?: SongVideo | null;
};
type UpdateSetlistPayload = Partial<Pick<Setlist, "name" | "date">> & {
  songs?: SetlistSongInput[];
  /** The `updatedAt` of the copy the song list was built from; required with `songs`. */
  expectedUpdatedAt?: string;
};
type SetlistSongChanges = Partial<Pick<SetlistSongInput, "key" | "notes" | "sectionOrder" | "video">>;

const SETLIST_NOT_FOUND = "Setlist not found";
const SETLIST_CHANGED = "This setlist changed. Try again.";
const SETLIST_SONG_REMOVED = "This song is no longer in the setlist.";

/** Says who picked a song's key as its reader sees them, or undefined when nobody noted it. */
function toKeyAuthor(
  row: SetlistSongRow,
  name: string | null,
  reader: Actor,
): KeyAuthor | undefined {
  return row.musicalKey && row.keySetAt
    ? {
        name: name?.trim() || undefined,
        isYou: row.keySetBy === reader.userId,
        setAt: row.keySetAt.toISOString(),
        previousKey: row.previousKey || undefined,
      }
    : undefined;
}

/** Notes who sets a song's key and when, or nothing when the key stays what it was. Someone who takes their own change back leaves no key from before, or they would be offered to undo that as well. */
function noteKeySetter(
  row: Pick<SetlistSongRow, "musicalKey" | "previousKey" | "keySetBy"> | undefined,
  newKey: string | null,
  actor: Actor,
): Partial<KeySetValues> {
  const oldKey = row?.musicalKey ?? null;

  if (oldKey === newKey) {
    return {};
  }

  const isUndo = row?.keySetBy === actor.userId && row.previousKey === newKey;

  return {
    previousKey: isUndo ? null : oldKey,
    keySetBy: actor.userId,
    keySetAt: new Date(),
  };
}

/** Keeps the stored video when the sender named none, so an app from before videos existed can't clear it. */
function toVideoValues(
  video: SongVideo | null | undefined,
  row: SetlistSongRow | undefined,
): Pick<SetlistSongValues, "youtubeId" | "youtubeStartSeconds"> {
  if (video === undefined) {
    return {
      youtubeId: row?.youtubeId ?? null,
      youtubeStartSeconds: row?.youtubeStartSeconds ?? null,
    };
  }

  return {
    youtubeId: video?.youtubeId ?? null,
    youtubeStartSeconds: video?.startSeconds ?? null,
  };
}

function toSetlistSong(
  row: SetlistSongRow,
  songRow: SongRow,
  fileRows: SongFileRow[],
  keyAuthor: KeyAuthor | undefined,
): SetlistSong {
  return {
    id: row.id,
    songId: row.songId,
    title: songRow.title,
    artist: songRow.artist,
    key: row.musicalKey || "",
    keyAuthor,
    notes: row.notes || "",
    order: row.position,
    sectionOrder: (row.sectionOrder as SectionOrder | null) || undefined,
    video: row.youtubeId
      ? { youtubeId: row.youtubeId, startSeconds: row.youtubeStartSeconds ?? 0 }
      : undefined,
    song: toSong(songRow, fileRows),
  };
}

async function toSetlists(
  database: DatabaseOrTransaction,
  rows: SetlistRow[],
  reader: Actor,
): Promise<Setlist[]> {
  const entries =
    rows.length === 0
      ? []
      : await database
          .select({ entry: setlistSongs, song: songs, keySetter: user.name })
          .from(setlistSongs)
          .innerJoin(songs, eq(setlistSongs.songId, songs.id))
          .leftJoin(user, eq(setlistSongs.keySetBy, user.id))
          .where(
            inArray(
              setlistSongs.setlistId,
              rows.map((row) => row.id),
            ),
          )
          .orderBy(asc(setlistSongs.position), asc(setlistSongs.createdAt), asc(setlistSongs.id));
  const fileRows = await loadSongFileRows(database, [
    ...new Set(entries.map(({ song }) => song.id)),
  ]);

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    date: row.date.toISOString(),
    songs: entries
      .filter(({ entry }) => entry.setlistId === row.id)
      .map(({ entry, song, keySetter }) =>
        toSetlistSong(
          entry,
          song,
          fileRows.get(song.id) ?? [],
          toKeyAuthor(entry, keySetter, reader),
        ),
      ),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

async function requireSetlistRow(
  database: Database,
  actor: Actor,
  setlistId: string,
): Promise<SetlistRow> {
  const [row] = isUuid(setlistId)
    ? await database.select().from(setlists).where(eq(setlists.id, setlistId))
    : [];

  await requireRowMembership(database, actor, row?.organizationId, SETLIST_NOT_FOUND);

  return row as SetlistRow;
}

function parseName(name: unknown): string {
  if (typeof name !== "string" || name.trim() === "") {
    throw new ServiceError("invalid", "Setlist name is required");
  }

  return name;
}

function parseDate(date: unknown): Date {
  const parsed = typeof date === "string" ? new Date(date) : new Date(Number.NaN);

  if (Number.isNaN(parsed.getTime())) {
    throw new ServiceError("invalid", "Setlist date is not a valid date");
  }

  return parsed;
}

async function requireSongsInOrganization(
  transaction: Transaction,
  organizationId: string,
  songIds: string[],
): Promise<void> {
  const found = songIds.every(isUuid)
    ? await transaction
        .select({ id: songs.id })
        .from(songs)
        .where(and(inArray(songs.id, songIds), eq(songs.organizationId, organizationId)))
    : [];

  if (found.length !== songIds.length) {
    throw new ServiceError("invalid", "Every song must belong to the setlist's organization");
  }
}

function hasChanged(row: SetlistSongRow, values: SetlistSongValues): boolean {
  return (
    row.songId !== values.songId ||
    row.position !== values.position ||
    row.musicalKey !== values.musicalKey ||
    row.notes !== values.notes ||
    row.youtubeId !== values.youtubeId ||
    row.youtubeStartSeconds !== values.youtubeStartSeconds ||
    JSON.stringify(row.sectionOrder) !== JSON.stringify(values.sectionOrder)
  );
}

async function insertSetlistSongs(
  transaction: Transaction,
  setlistId: string,
  inserts: Array<{ id?: string; values: SetlistSongValues }>,
  actor: Actor,
): Promise<void> {
  if (inserts.length === 0) {
    return;
  }

  const candidateIds = inserts.flatMap((insert) => (insert.id ? [insert.id] : []));
  const taken =
    candidateIds.length === 0
      ? []
      : await transaction
          .select({ id: setlistSongs.id })
          .from(setlistSongs)
          .where(inArray(setlistSongs.id, candidateIds));
  const unavailableIds = new Set(taken.map((row) => row.id));

  await transaction.insert(setlistSongs).values(
    inserts.map((insert) => {
      // A client id is kept so a retried save matches its rows instead of adding them twice.
      const keepId = insert.id !== undefined && !unavailableIds.has(insert.id);

      if (insert.id) {
        unavailableIds.add(insert.id);
      }

      return {
        ...insert.values,
        ...noteKeySetter(undefined, insert.values.musicalKey, actor),
        setlistId,
        id: keepId ? insert.id : undefined,
      };
    }),
  );
}

/** Makes the setlist's song rows match the payload, pairing incoming songs with stored rows by row id. */
async function reconcileSetlistSongs(
  transaction: Transaction,
  setlist: Pick<SetlistRow, "id" | "organizationId">,
  incoming: SetlistSongInput[],
  actor: Actor,
): Promise<void> {
  await requireSongsInOrganization(transaction, setlist.organizationId, [
    ...new Set(incoming.map((song) => song.songId)),
  ]);

  const existing = await transaction
    .select()
    .from(setlistSongs)
    .where(eq(setlistSongs.setlistId, setlist.id));
  const existingById = new Map(existing.map((row) => [row.id, row]));
  const matchedIds = new Set<string>();
  const updates: Array<{ id: string; values: SetlistSongValues & Partial<KeySetValues> }> = [];
  const inserts: Array<{ id?: string; values: SetlistSongValues }> = [];

  incoming.forEach((song, index) => {
    const row = song.id && !matchedIds.has(song.id) ? existingById.get(song.id) : undefined;
    const values: SetlistSongValues = {
      songId: song.songId,
      position: Number.isInteger(song.order) ? (song.order as number) : index,
      musicalKey: song.key || null,
      notes: song.notes || null,
      sectionOrder: song.sectionOrder || null,
      ...toVideoValues(song.video, row),
    };

    if (row) {
      matchedIds.add(row.id);

      if (hasChanged(row, values)) {
        updates.push({
          id: row.id,
          values: { ...values, ...noteKeySetter(row, values.musicalKey, actor) },
        });
      }
    } else {
      inserts.push({
        id: isUuid(song.id) && !existingById.has(song.id) ? song.id : undefined,
        values,
      });
    }
  });

  const removedIds = existing.filter((row) => !matchedIds.has(row.id)).map((row) => row.id);

  if (removedIds.length > 0) {
    await transaction.delete(setlistSongs).where(inArray(setlistSongs.id, removedIds));
  }

  for (const update of updates) {
    await transaction.update(setlistSongs).set(update.values).where(eq(setlistSongs.id, update.id));
  }

  await insertSetlistSongs(transaction, setlist.id, inserts, actor);
}

/** Lists an organization's setlists with their songs, latest date first; any member may read them. */
async function listSetlists(
  database: Database,
  actor: Actor,
  input: { organizationId: string },
): Promise<Setlist[]> {
  await requireMembership(database, actor, input.organizationId);

  const rows = await database
    .select()
    .from(setlists)
    .where(eq(setlists.organizationId, input.organizationId))
    .orderBy(desc(setlists.date), desc(setlists.createdAt), desc(setlists.id));

  return toSetlists(database, rows, actor);
}

/** Returns one setlist with its songs in order; any member of its organization may read it and everyone else gets `not_found`. */
async function getSetlist(
  database: Database,
  actor: Actor,
  input: { setlistId: string },
): Promise<Setlist> {
  const row = await requireSetlistRow(database, actor, input.setlistId);
  const [setlist] = await toSetlists(database, [row], actor);

  return setlist;
}

/** Creates an empty setlist in an organization; any member may. */
async function createSetlist(
  database: Database,
  actor: Actor,
  input: CreateSetlistInput,
): Promise<Setlist> {
  await requireMembership(database, actor, input.organizationId);

  const [row] = await database
    .insert(setlists)
    .values({
      organizationId: input.organizationId,
      name: parseName(input.name),
      date: parseDate(input.date),
    })
    .returning();
  const [setlist] = await toSetlists(database, [row], actor);

  return setlist;
}

/** Locks a setlist until the transaction ends, so two saves of one setlist run one after the other. */
async function lockSetlistRow(transaction: Transaction, setlistId: string): Promise<SetlistRow> {
  const [row] = await transaction
    .select()
    .from(setlists)
    .where(eq(setlists.id, setlistId))
    .for("update");

  if (!row) {
    throw new ServiceError("not_found", SETLIST_NOT_FOUND);
  }

  return row;
}

/** Picks a save time later than the last one, because clients compare save times to spot an old copy. */
function nextUpdatedAt(row: SetlistRow): Date {
  return new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1));
}

/**
 * Saves a setlist's name, date and full song list in one transaction; any member of its organization may and everyone else gets `not_found`.
 * A song list built from an old copy gets `conflict`, because saving it would undo what others changed since.
 */
async function updateSetlist(
  database: Database,
  actor: Actor,
  input: { setlistId: string; payload: UpdateSetlistPayload },
): Promise<Setlist> {
  const { payload } = input;
  const existing = await requireSetlistRow(database, actor, input.setlistId);
  const name = payload.name === undefined ? undefined : parseName(payload.name);
  const date = payload.date === undefined ? undefined : parseDate(payload.date);

  if (payload.songs !== undefined && !Array.isArray(payload.songs)) {
    throw new ServiceError("invalid", "Songs must be a list");
  }

  const updated = await database.transaction(async (transaction) => {
    const current = await lockSetlistRow(transaction, existing.id);

    if (payload.songs && payload.expectedUpdatedAt !== current.updatedAt.toISOString()) {
      throw new ServiceError("conflict", SETLIST_CHANGED);
    }

    const [row] = await transaction
      .update(setlists)
      .set({ name, date, updatedAt: nextUpdatedAt(current) })
      .where(eq(setlists.id, current.id))
      .returning();

    if (payload.songs) {
      await reconcileSetlistSongs(transaction, row, payload.songs, actor);
    }

    return row;
  });
  const [setlist] = await toSetlists(database, [updated], actor);

  return setlist;
}

/** Changes the sent fields of one song in a setlist and nothing else, so it is safe from an old copy; any member of its organization may and everyone else gets `not_found`. */
async function updateSetlistSong(
  database: Database,
  actor: Actor,
  input: { setlistId: string; setlistSongId: string; changes: SetlistSongChanges },
): Promise<Setlist> {
  const { changes, setlistSongId } = input;
  const existing = await requireSetlistRow(database, actor, input.setlistId);

  const updated = await database.transaction(async (transaction) => {
    const current = await lockSetlistRow(transaction, existing.id);
    const [entry] = isUuid(setlistSongId)
      ? await transaction
          .select()
          .from(setlistSongs)
          .where(and(eq(setlistSongs.id, setlistSongId), eq(setlistSongs.setlistId, current.id)))
      : [];

    if (!entry) {
      throw new ServiceError("conflict", SETLIST_SONG_REMOVED);
    }

    const musicalKey = changes.key === undefined ? entry.musicalKey : changes.key || null;

    await transaction
      .update(setlistSongs)
      .set({
        musicalKey,
        ...noteKeySetter(entry, musicalKey, actor),
        notes: changes.notes === undefined ? entry.notes : changes.notes || null,
        sectionOrder:
          changes.sectionOrder === undefined ? entry.sectionOrder : changes.sectionOrder || null,
        ...toVideoValues(changes.video, entry),
      })
      .where(eq(setlistSongs.id, entry.id));

    const [row] = await transaction
      .update(setlists)
      .set({ updatedAt: nextUpdatedAt(current) })
      .where(eq(setlists.id, current.id))
      .returning();

    return row;
  });
  const [setlist] = await toSetlists(database, [updated], actor);

  return setlist;
}

/** Deletes a setlist and its song entries; any member of its organization may and everyone else gets `not_found`. */
async function deleteSetlist(
  database: Database,
  actor: Actor,
  input: { setlistId: string },
): Promise<void> {
  const existing = await requireSetlistRow(database, actor, input.setlistId);

  await database.delete(setlists).where(eq(setlists.id, existing.id));
}

export {
  createSetlist,
  deleteSetlist,
  getSetlist,
  listSetlists,
  updateSetlist,
  updateSetlistSong,
};
export type { CreateSetlistInput, SetlistSongChanges, SetlistSongInput, UpdateSetlistPayload };
