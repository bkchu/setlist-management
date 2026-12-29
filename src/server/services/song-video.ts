import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Transaction } from "@/db/client";
import { setlistSongs, setlists, songs } from "@/db/schema";
import type { SetlistVideoChange, SongVideo, SongVideoChange } from "@/types";
import { ServiceError } from "./errors";

type VideoColumns = { youtubeId: string | null; youtubeStartSeconds: number | null };

/** What a setlist's own video says when the song has none there on purpose; NULL follows the song instead. */
const NO_VIDEO_HERE = "";
const VIDEO_CHANGED = "Someone else just changed this song's video. Pick the one to use.";
const NO_VIDEO: VideoColumns = { youtubeId: NO_VIDEO_HERE, youtubeStartSeconds: null };
const FOLLOW_SONG: VideoColumns = { youtubeId: null, youtubeStartSeconds: null };

/** Reads a video out of the columns a song and a setlist's song both have. */
function toSongVideo({ youtubeId, youtubeStartSeconds }: VideoColumns): SongVideo | undefined {
  return youtubeId ? { youtubeId, startSeconds: youtubeStartSeconds ?? 0 } : undefined;
}

/** Reads what a setlist does with a song's video: its own, `null` for none, or undefined when it follows the song. */
function toOwnVideo(row: VideoColumns): SongVideo | null | undefined {
  return row.youtubeId === NO_VIDEO_HERE ? null : toSongVideo(row);
}

/** Writes a video into the columns a song and a setlist's song both have. */
function toVideoColumns(video: SongVideo): VideoColumns {
  return { youtubeId: video.youtubeId, youtubeStartSeconds: video.startSeconds };
}

/** Tells whether two videos are the same one from the same second. */
function isSameVideo(one: SongVideo | undefined, other: SongVideo | undefined): boolean {
  return one?.youtubeId === other?.youtubeId && one?.startSeconds === other?.startSeconds;
}

/** Gives past setlists that followed the song a copy of what it had, a video or none, so they keep showing what was played. */
async function keepVideoInPastSetlists(
  transaction: Transaction,
  songId: string,
  video: SongVideo | undefined,
): Promise<void> {
  const past = transaction
    .select({ id: setlists.id })
    .from(setlists)
    // The server can't know the team's time zone, and a setlist must not count as past on its own evening.
    .where(sql`${setlists.date} < now() - interval '24 hours'`);

  await transaction
    .update(setlistSongs)
    .set(video ? toVideoColumns(video) : NO_VIDEO)
    .where(
      and(
        eq(setlistSongs.songId, songId),
        isNull(setlistSongs.youtubeId),
        inArray(setlistSongs.setlistId, past),
      ),
    );
}

/**
 * Changes the video a song has in every setlist without its own.
 * It locks the song, so a caller that changes a setlist too must have locked that one first.
 */
async function changeSongVideo(
  transaction: Transaction,
  songId: string,
  { video, replaces }: SongVideoChange,
): Promise<void> {
  const [song] = await transaction.select().from(songs).where(eq(songs.id, songId)).for("update");

  if (!song) {
    throw new ServiceError("not_found", "Song not found");
  }

  const current = toSongVideo(song);
  const next = video ?? undefined;

  if (isSameVideo(current, next)) {
    return;
  }

  if (!isSameVideo(current, replaces ?? undefined)) {
    throw new ServiceError("conflict", VIDEO_CHANGED);
  }

  await keepVideoInPastSetlists(transaction, songId, current);

  await transaction
    .update(songs)
    .set({
      ...(next ? toVideoColumns(next) : FOLLOW_SONG),
      updatedAt: new Date(),
    })
    .where(eq(songs.id, songId));
}

/** Finds what a setlist itself has to store after a change of the song's video in it. */
function toColumnsHere(change: SetlistVideoChange): VideoColumns {
  const own = change.scope === "song" ? change.ownVideo : change.video;

  if (own === undefined || own === "song") {
    return FOLLOW_SONG;
  }

  return own ? toVideoColumns(own) : NO_VIDEO;
}

/** Tells whether a setlist does the same with a song's video as before: its own, none, or following the song. */
function isSameHere(one: VideoColumns, other: VideoColumns): boolean {
  return (
    one.youtubeId === other.youtubeId &&
    (one.youtubeStartSeconds ?? 0) === (other.youtubeStartSeconds ?? 0)
  );
}

/**
 * Carries out what someone chose for a song's video in a setlist, and returns what the setlist itself has to store.
 * `entry` is the setlist's song as it is now, and is missing for one that is being added.
 */
async function applyVideoChange(
  transaction: Transaction,
  songId: string,
  change: SetlistVideoChange | undefined,
  entry?: VideoColumns,
): Promise<Partial<VideoColumns>> {
  if (!change) {
    return {};
  }

  const next = toColumnsHere(change);

  if (entry && change.replacesHere !== undefined && !isSameHere(entry, next)) {
    const seen = toColumnsHere({ scope: "setlist", video: change.replacesHere });

    if (!isSameHere(entry, seen)) {
      throw new ServiceError("conflict", VIDEO_CHANGED);
    }
  }

  if (change.scope === "song") {
    await changeSongVideo(transaction, songId, change);
  }

  return next;
}

export { applyVideoChange, changeSongVideo, toOwnVideo, toSongVideo };
