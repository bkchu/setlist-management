import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Database, DatabaseOrTransaction, Transaction } from "@/db/client";
import { setlistSongs, setlists, songs } from "@/db/schema";
import type { SectionOrder, Setlist, SetlistSong } from "@/types";
import { isUuid, requireMembership, requireRowMembership } from "./access";
import type { Actor } from "./access";
import { ServiceError } from "./errors";
import { loadSongFileRows, toSong } from "./songs";
import type { SongFileRow, SongRow } from "./songs";

type SetlistRow = typeof setlists.$inferSelect;
type SetlistSongRow = typeof setlistSongs.$inferSelect;
type SetlistSongValues = Pick<
  SetlistSongRow,
  "songId" | "position" | "musicalKey" | "notes" | "sectionOrder"
>;

type CreateSetlistInput = { name: string; date: string; organizationId: string };
type SetlistSongInput = {
  id?: string;
  songId: string;
  order?: number;
  key?: string | null;
  notes?: string | null;
  sectionOrder?: SectionOrder | null;
};
type UpdateSetlistPayload = Partial<Pick<Setlist, "name" | "date">> & {
  songs?: SetlistSongInput[];
};

const SETLIST_NOT_FOUND = "Setlist not found";

function toSetlistSong(
  row: SetlistSongRow,
  songRow: SongRow,
  fileRows: SongFileRow[],
): SetlistSong {
  return {
    id: row.id,
    songId: row.songId,
    title: songRow.title,
    artist: songRow.artist,
    key: row.musicalKey || "",
    notes: row.notes || "",
    order: row.position,
    sectionOrder: (row.sectionOrder as SectionOrder | null) || undefined,
    song: toSong(songRow, fileRows),
  };
}

async function toSetlists(database: DatabaseOrTransaction, rows: SetlistRow[]): Promise<Setlist[]> {
  const entries =
    rows.length === 0
      ? []
      : await database
          .select({ entry: setlistSongs, song: songs })
          .from(setlistSongs)
          .innerJoin(songs, eq(setlistSongs.songId, songs.id))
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
      .map(({ entry, song }) => toSetlistSong(entry, song, fileRows.get(song.id) ?? [])),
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
    JSON.stringify(row.sectionOrder) !== JSON.stringify(values.sectionOrder)
  );
}

async function insertSetlistSongs(
  transaction: Transaction,
  setlistId: string,
  inserts: Array<{ id?: string; values: SetlistSongValues }>,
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

      return { ...insert.values, setlistId, id: keepId ? insert.id : undefined };
    }),
  );
}

/** Makes the setlist's song rows match the payload, pairing incoming songs with stored rows by row id. */
async function reconcileSetlistSongs(
  transaction: Transaction,
  setlist: Pick<SetlistRow, "id" | "organizationId">,
  incoming: SetlistSongInput[],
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
  const updates: Array<{ id: string; values: SetlistSongValues }> = [];
  const inserts: Array<{ id?: string; values: SetlistSongValues }> = [];

  incoming.forEach((song, index) => {
    const values: SetlistSongValues = {
      songId: song.songId,
      position: Number.isInteger(song.order) ? (song.order as number) : index,
      musicalKey: song.key || null,
      notes: song.notes || null,
      sectionOrder: song.sectionOrder || null,
    };
    const row = song.id && !matchedIds.has(song.id) ? existingById.get(song.id) : undefined;

    if (row) {
      matchedIds.add(row.id);

      if (hasChanged(row, values)) {
        updates.push({ id: row.id, values });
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

  await insertSetlistSongs(transaction, setlist.id, inserts);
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

  return toSetlists(database, rows);
}

/** Returns one setlist with its songs in order; any member of its organization may read it and everyone else gets `not_found`. */
async function getSetlist(
  database: Database,
  actor: Actor,
  input: { setlistId: string },
): Promise<Setlist> {
  const row = await requireSetlistRow(database, actor, input.setlistId);
  const [setlist] = await toSetlists(database, [row]);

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
  const [setlist] = await toSetlists(database, [row]);

  return setlist;
}

/** Saves a setlist's name, date and full song list in one transaction; any member of its organization may and everyone else gets `not_found`. */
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
    // Writing the setlist row first also locks it, so two saves of one setlist reconcile songs one after the other.
    const [row] = await transaction
      .update(setlists)
      .set({ name, date, updatedAt: new Date() })
      .where(eq(setlists.id, existing.id))
      .returning();

    if (!row) {
      throw new ServiceError("not_found", SETLIST_NOT_FOUND);
    }

    if (payload.songs) {
      await reconcileSetlistSongs(transaction, row, payload.songs);
    }

    return row;
  });
  const [setlist] = await toSetlists(database, [updated]);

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

export { createSetlist, deleteSetlist, getSetlist, listSetlists, updateSetlist };
export type { CreateSetlistInput, SetlistSongInput, UpdateSetlistPayload };
