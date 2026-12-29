import { and, asc, desc, eq, inArray, isNotNull, ne, or } from "drizzle-orm";
import type { Database, DatabaseOrTransaction, Transaction } from "@/db/client";
import { chartReadings, setlistSongs, setlists, songFiles, songs } from "@/db/schema";
import { getStorage } from "@/server/storage";
import type { KeyedSongFiles, SectionOrder, Song, SongFile, SongVideoChange } from "@/types";
import { isUuid, requireMembership, requireRowMembership } from "./access";
import type { Actor } from "./access";
import { readingSummaryColumns, toReadingSummary } from "./chart-reading-summary";
import type { ReadingSummaryRow } from "./chart-reading-summary";
import { ServiceError } from "./errors";
import { isUploadPath } from "./song-files";
import { changeSongVideo, toSongVideo } from "./song-video";

type SongRow = typeof songs.$inferSelect;
type SongFileRow = typeof songFiles.$inferSelect & { reading: ReadingSummaryRow | null };
type KeyHistoryRow = {
  id: string;
  songId: string;
  key: string | null;
  playedAt: Date;
  setlistId: string;
  setlistName: string;
};

type SongFileParts = { files?: SongFile[]; keyedFiles?: KeyedSongFiles };
type CreateSongInput = SongFileParts & {
  organizationId: string;
  title: string;
  artist?: string;
  notes?: string;
  defaultSectionOrder?: SectionOrder;
};
/** The key is left out for a chart nobody has named a key for; reading the chart fills it in. */
type AddedSongFile = { musicalKey?: string | null; file: SongFile };
type SongPatch = Partial<Pick<Song, "title" | "artist" | "notes" | "defaultSectionOrder">> & {
  addFiles?: AddedSongFile[];
  removeFilePaths?: string[];
  videoChange?: SongVideoChange;
};
type NewSongFile = {
  id?: string;
  path: string;
  name: string;
  contentType: string;
  size: number;
  musicalKey: string | null;
  position: number;
};

const SONG_NOT_FOUND = "Song not found";
const FALLBACK_CONTENT_TYPE = "application/octet-stream";
const MAX_FILE_SIZE = 2_147_483_647;

function toSongFile(row: SongFileRow): SongFile {
  return {
    id: row.id,
    name: row.name,
    path: row.path,
    type: row.contentType,
    size: row.size,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(row.reading ? { reading: toReadingSummary(row.reading) } : {}),
  };
}

/** Maps a song row, its file rows (already in position order) and optionally its key history rows to the client `Song`. */
function toSong(row: SongRow, fileRows: SongFileRow[], keyHistoryRows?: KeyHistoryRow[]): Song {
  const files: SongFile[] = [];
  const keyedFiles: Record<string, SongFile[]> = {};

  fileRows.forEach((fileRow) => {
    if (fileRow.musicalKey === null) {
      files.push(toSongFile(fileRow));
    } else {
      keyedFiles[fileRow.musicalKey] = [
        ...(keyedFiles[fileRow.musicalKey] ?? []),
        toSongFile(fileRow),
      ];
    }
  });

  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    notes: row.notes || "",
    files,
    keyedFiles: keyedFiles as KeyedSongFiles,
    defaultSectionOrder: (row.defaultSectionOrder as SectionOrder | null) || undefined,
    video: toSongVideo(row),
    ...(keyHistoryRows
      ? {
          keyHistory: keyHistoryRows.map((historyRow) => ({
            id: historyRow.id,
            key: historyRow.key ?? "",
            playedAt: historyRow.playedAt.toISOString(),
            setlistId: historyRow.setlistId,
            setlistName: historyRow.setlistName,
          })),
        }
      : {}),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function groupBySongId<Row extends { songId: string }>(rows: Row[]): Map<string, Row[]> {
  const grouped = new Map<string, Row[]>();

  rows.forEach((row) => {
    grouped.set(row.songId, [...(grouped.get(row.songId) ?? []), row]);
  });

  return grouped;
}

/** Loads the file rows of the given songs in position order, grouped by song id. */
async function loadSongFileRows(
  database: DatabaseOrTransaction,
  songIds: string[],
): Promise<Map<string, SongFileRow[]>> {
  if (songIds.length === 0) {
    return new Map();
  }

  const rows = await database
    .select({
      file: songFiles,
      reading: readingSummaryColumns,
    })
    .from(songFiles)
    .leftJoin(chartReadings, eq(chartReadings.songFileId, songFiles.id))
    .where(inArray(songFiles.songId, songIds))
    .orderBy(asc(songFiles.position), asc(songFiles.createdAt), asc(songFiles.id));

  return groupBySongId(rows.map(({ file, reading }) => ({ ...file, reading })));
}

async function loadKeyHistoryRows(
  database: DatabaseOrTransaction,
  songIds: string[],
): Promise<Map<string, KeyHistoryRow[]>> {
  if (songIds.length === 0) {
    return new Map();
  }

  const rows = await database
    .select({
      id: setlistSongs.id,
      songId: setlistSongs.songId,
      key: setlistSongs.musicalKey,
      playedAt: setlists.date,
      setlistId: setlists.id,
      setlistName: setlists.name,
    })
    .from(setlistSongs)
    .innerJoin(setlists, eq(setlistSongs.setlistId, setlists.id))
    .where(
      and(
        inArray(setlistSongs.songId, songIds),
        isNotNull(setlistSongs.musicalKey),
        ne(setlistSongs.musicalKey, ""),
      ),
    )
    .orderBy(desc(setlists.date), asc(setlistSongs.position), asc(setlistSongs.id));

  return groupBySongId(rows);
}

async function toSongs(database: DatabaseOrTransaction, rows: SongRow[]): Promise<Song[]> {
  const songIds = rows.map((row) => row.id);
  const [fileRows, keyHistoryRows] = await Promise.all([
    loadSongFileRows(database, songIds),
    loadKeyHistoryRows(database, songIds),
  ]);

  return rows.map((row) =>
    toSong(row, fileRows.get(row.id) ?? [], keyHistoryRows.get(row.id) ?? []),
  );
}

async function findSongRow(
  database: DatabaseOrTransaction,
  songId: string,
): Promise<SongRow | undefined> {
  if (!isUuid(songId)) {
    return undefined;
  }

  const [row] = await database.select().from(songs).where(eq(songs.id, songId));

  return row;
}

async function requireSongRow(database: Database, actor: Actor, songId: string): Promise<SongRow> {
  const row = await findSongRow(database, songId);

  await requireRowMembership(database, actor, row?.organizationId, SONG_NOT_FOUND);

  return row as SongRow;
}

function toNewSongFile(file: SongFile, musicalKey: string | null, position: number): NewSongFile {
  if (!file || typeof file.path !== "string" || file.path === "") {
    throw new ServiceError("invalid", "Every file needs a path");
  }

  const size = Number.isFinite(file.size) ? Math.trunc(file.size) : 0;

  return {
    id: isUuid(file.id) ? file.id : undefined,
    path: file.path,
    name: typeof file.name === "string" && file.name ? file.name : "Untitled",
    contentType: typeof file.type === "string" && file.type ? file.type : FALLBACK_CONTENT_TYPE,
    size: Math.min(Math.max(size, 0), MAX_FILE_SIZE),
    musicalKey,
    position,
  };
}

function toFileList(files: unknown): SongFile[] {
  if (files !== undefined && !Array.isArray(files)) {
    throw new ServiceError("invalid", "Files must be a list");
  }

  return files ?? [];
}

function listNewSongFiles(parts: SongFileParts): NewSongFile[] {
  const unkeyed = toFileList(parts.files).map((file, index) => toNewSongFile(file, null, index));
  const keyed = Object.entries(parts.keyedFiles ?? {}).flatMap(([musicalKey, files]) => {
    if (musicalKey === "") {
      throw new ServiceError("invalid", "A keyed file group needs a key");
    }

    return toFileList(files).map((file, index) => toNewSongFile(file, musicalKey, index));
  });

  return [...unkeyed, ...keyed];
}

async function insertSongFiles(
  transaction: Transaction,
  song: Pick<SongRow, "id" | "organizationId">,
  files: NewSongFile[],
): Promise<void> {
  if (files.length === 0) {
    return;
  }

  if (files.some((file) => !isUploadPath(file.path, song.organizationId))) {
    throw new ServiceError("invalid", "A new file must be uploaded to this organization first");
  }

  const paths = files.map((file) => file.path);

  if (new Set(paths).size !== paths.length) {
    throw new ServiceError("invalid", "The same file is listed more than once");
  }

  const ids = files.flatMap((file) => (file.id ? [file.id] : []));
  const taken = await transaction
    .select({ id: songFiles.id, path: songFiles.path })
    .from(songFiles)
    .where(or(inArray(songFiles.path, paths), ids.length ? inArray(songFiles.id, ids) : undefined));

  if (taken.some((row) => paths.includes(row.path))) {
    throw new ServiceError("invalid", "A file is already attached to a song");
  }

  const unavailableIds = new Set(taken.map((row) => row.id));

  await transaction.insert(songFiles).values(
    files.map((file) => {
      const keepId = file.id !== undefined && !unavailableIds.has(file.id);

      if (file.id) {
        unavailableIds.add(file.id);
      }

      return {
        id: keepId ? file.id : undefined,
        songId: song.id,
        musicalKey: file.musicalKey,
        name: file.name,
        path: file.path,
        contentType: file.contentType,
        size: file.size,
        position: file.position,
      };
    }),
  );
}

/**
 * Adds and removes the named files of a song, leaves the rest alone, and returns the storage paths of the rows it deleted.
 * A file someone else already removed is skipped, and new files go after the ones their key already has.
 */
async function changeSongFiles(
  transaction: Transaction,
  song: Pick<SongRow, "id" | "organizationId">,
  { addFiles = [], removeFilePaths = [] }: Pick<SongPatch, "addFiles" | "removeFilePaths">,
): Promise<string[]> {
  const removed =
    removeFilePaths.length === 0
      ? []
      : await transaction
          .delete(songFiles)
          .where(and(eq(songFiles.songId, song.id), inArray(songFiles.path, removeFilePaths)))
          .returning({ path: songFiles.path });

  if (addFiles.length > 0) {
    const existing = await transaction
      .select({ position: songFiles.position })
      .from(songFiles)
      .where(eq(songFiles.songId, song.id));
    const lastPosition = Math.max(-1, ...existing.map((row) => row.position));

    await insertSongFiles(
      transaction,
      song,
      addFiles.map(({ musicalKey, file }, index) =>
        toNewSongFile(file, musicalKey || null, lastPosition + 1 + index),
      ),
    );
  }

  return removed.map((row) => row.path);
}

async function removeFromStorage(paths: string[]): Promise<void> {
  if (paths.length === 0) {
    return;
  }

  try {
    await getStorage().remove(paths);
  } catch (error) {
    // The rows are already gone, so failing here would report a saved change as lost; the objects are only orphans.
    console.error("Could not remove song files from storage", error);
  }
}

function requireTitle(title: unknown): void {
  if (typeof title !== "string" || title.trim() === "") {
    throw new ServiceError("invalid", "Song title is required");
  }
}

/** Lists an organization's songs, newest first; any member may read them. */
async function listSongs(
  database: Database,
  actor: Actor,
  input: { organizationId: string },
): Promise<Song[]> {
  await requireMembership(database, actor, input.organizationId);

  const rows = await database
    .select()
    .from(songs)
    .where(eq(songs.organizationId, input.organizationId))
    .orderBy(desc(songs.createdAt), desc(songs.id));

  return toSongs(database, rows);
}

/** Returns one song; any member of its organization may read it and everyone else gets `not_found`. */
async function getSong(database: Database, actor: Actor, input: { songId: string }): Promise<Song> {
  const row = await requireSongRow(database, actor, input.songId);
  const [song] = await toSongs(database, [row]);

  return song;
}

/** Creates a song with its chart files in an organization; any member may. */
async function createSong(database: Database, actor: Actor, input: CreateSongInput): Promise<Song> {
  await requireMembership(database, actor, input.organizationId);
  requireTitle(input.title);

  const created = await database.transaction(async (transaction) => {
    const [row] = await transaction
      .insert(songs)
      .values({
        organizationId: input.organizationId,
        title: input.title,
        artist: input.artist ?? "",
        notes: input.notes ?? "",
        defaultSectionOrder: input.defaultSectionOrder ?? null,
      })
      .returning();

    await insertSongFiles(transaction, row, listNewSongFiles(input));

    return row;
  });
  const [song] = await toSongs(database, [created]);

  return song;
}

/** Changes the sent fields of a song and adds or removes the named chart files, so it is safe from an old copy; any member of its organization may and everyone else gets `not_found`. */
async function updateSong(
  database: Database,
  actor: Actor,
  input: { songId: string; patch: SongPatch },
): Promise<Song> {
  const { patch } = input;
  const existing = await requireSongRow(database, actor, input.songId);

  if (patch.title !== undefined) {
    requireTitle(patch.title);
  }

  const { updated, removedPaths } = await database.transaction(async (transaction) => {
    if (patch.videoChange) {
      await changeSongVideo(transaction, existing.id, patch.videoChange);
    }

    // Writing the song row first also locks it, so two saves of one song change its files one after the other.
    const [row] = await transaction
      .update(songs)
      .set({
        title: patch.title,
        artist: patch.artist,
        notes: patch.notes,
        defaultSectionOrder: patch.defaultSectionOrder,
        updatedAt: new Date(),
      })
      .where(eq(songs.id, existing.id))
      .returning();

    if (!row) {
      throw new ServiceError("not_found", SONG_NOT_FOUND);
    }

    return { updated: row, removedPaths: await changeSongFiles(transaction, row, patch) };
  });

  await removeFromStorage(removedPaths);

  const [song] = await toSongs(database, [updated]);

  return song;
}

/** Deletes a song, its setlist entries and its stored chart files; any member of its organization may and everyone else gets `not_found`. */
async function deleteSong(
  database: Database,
  actor: Actor,
  input: { songId: string },
): Promise<void> {
  const existing = await requireSongRow(database, actor, input.songId);
  const removedPaths = await database.transaction(async (transaction) => {
    const fileRows = await transaction
      .select({ path: songFiles.path })
      .from(songFiles)
      .where(eq(songFiles.songId, existing.id));

    await transaction.delete(songs).where(eq(songs.id, existing.id));

    return fileRows.map((fileRow) => fileRow.path);
  });

  await removeFromStorage(removedPaths);
}

export { createSong, deleteSong, getSong, listSongs, loadSongFileRows, toSong, updateSong };
export type { AddedSongFile, CreateSongInput, SongFileRow, SongPatch, SongRow };
