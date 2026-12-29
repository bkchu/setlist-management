import type { Setlist, SongVideo } from "@/types";

type LastVideo = { video: SongVideo; date: string };
type VideoTime = Record<"hours" | "minutes" | "seconds", string>;

const YOUTUBE_ID = /^[\w-]{11}$/;
const YOUTUBE_LINK =
  /(?<![\w.-])(?:https?:\/\/)?(?:[\w-]+\.)*(?:youtube(?:-nocookie)?\.com|youtu\.be)\/[^\s<>"']+/i;
// A time of day, like the "8:30 am" of a rehearsal, is no place in a video.
const CLOCK_TIME = /(?<![\d:])\d{1,2}(?::[0-5]\d){1,2}(?![\d:])(?!\s*[ap]\.?m\b)/gi;
const MAX_VIDEO_START_SECONDS = 86_399;

/** Adds up hours, minutes and seconds, from the smallest unit up. */
function sumTime(parts: string[]): number {
  const total = [...parts]
    .reverse()
    .reduce((sum, part, position) => sum + (Number(part) || 0) * 60 ** position, 0);

  return Math.min(total, MAX_VIDEO_START_SECONDS);
}

/** Reads the start time YouTube puts in a link: `1234`, `1234s` or `1h2m3s`. */
function parseLinkTime(text: string): number {
  const units = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?/i.exec(text);

  return units ? sumTime([units[1], units[2], units[3]]) : 0;
}

/** Finds the video id in any of the link shapes YouTube hands out. */
function getYoutubeId(link: URL): string | undefined {
  const [first = "", second = ""] = link.pathname.split("/").filter(Boolean);
  const candidate = link.hostname.toLowerCase().endsWith("youtu.be")
    ? first
    : /^(?:live|shorts|embed|v)$/.test(first)
      ? second
      : (link.searchParams.get("v") ?? "");
  // A link at the end of a sentence brings its full stop or bracket along.
  const youtubeId = candidate.replace(/[^\w-].*$/, "");

  return YOUTUBE_ID.test(youtubeId) ? youtubeId : undefined;
}

/** Finds the first YouTube video in a pasted link or message, with the time it should start at when the link or the message names one. */
function findSongVideo(text: string): SongVideo | undefined {
  const match = YOUTUBE_LINK.exec(text)?.[0];

  if (!match) {
    return undefined;
  }

  const address = /^https?:/i.test(match) ? match : `https://${match}`;

  if (!URL.canParse(address)) {
    return undefined;
  }

  const link = new URL(address);
  const youtubeId = getYoutubeId(link);

  if (!youtubeId) {
    return undefined;
  }

  const linkTime =
    link.searchParams.get("t") ??
    link.searchParams.get("start") ??
    /[#&]t=([^&]+)/.exec(link.hash)?.[1];

  if (linkTime) {
    return { youtubeId, startSeconds: parseLinkTime(linkTime) };
  }

  const times = text.replace(match, " ").match(CLOCK_TIME) ?? [];

  return { youtubeId, startSeconds: times.length === 1 ? sumTime(times[0].split(":")) : 0 };
}

/** Writes a time the way YouTube shows it: `4:05` or `1:02:03`. */
function formatVideoTime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");

  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

/** Splits a start time into what goes in the hour, minute and second boxes; an empty box means zero. */
function splitVideoTime(seconds: number): VideoTime {
  return {
    hours: String(Math.floor(seconds / 3600) || ""),
    minutes: String(Math.floor((seconds % 3600) / 60) || ""),
    seconds: String(seconds % 60 || ""),
  };
}

/** Adds the hour, minute and second boxes up to a start time. */
function joinVideoTime({ hours, minutes, seconds }: VideoTime): number {
  return sumTime([hours, minutes, seconds]);
}

/** Reads a pasted time like `20:34` or `1:02:03`, or returns undefined for any other text. */
function parseVideoTime(text: string): number | undefined {
  return /^\s*\d{1,2}(?::\d{1,2}){1,2}\s*$/.test(text) ? sumTime(text.split(":")) : undefined;
}

/** Links to the video on YouTube at the time the song starts. */
function getWatchUrl({ youtubeId, startSeconds }: SongVideo): string {
  const url = `https://www.youtube.com/watch?v=${youtubeId}`;

  return startSeconds > 0 ? `${url}&t=${startSeconds}s` : url;
}

/** Links to the player that starts the video at the song. */
function getEmbedUrl({ youtubeId, startSeconds }: SongVideo): string {
  const settings = new URLSearchParams({
    start: String(startSeconds),
    autoplay: "1",
    playsinline: "1",
    rel: "0",
  });

  return `https://www.youtube-nocookie.com/embed/${youtubeId}?${settings}`;
}

/** Links to the video's still picture. */
function getThumbnailUrl({ youtubeId }: SongVideo): string {
  return `https://i.ytimg.com/vi/${youtubeId}/mqdefault.jpg`;
}

/** Finds the video each song last had in another setlist, other than the one it has now, by song id. */
function listLastVideos(
  setlists: Setlist[],
  currentSetlistId: string | undefined,
): Map<string, LastVideo> {
  const lastVideos = new Map<string, LastVideo>();

  for (const { id: setlistId, date, songs } of setlists) {
    for (const { songId, video, song } of setlistId === currentSetlistId ? [] : songs) {
      const known = lastVideos.get(songId);

      if (
        video &&
        video.youtubeId !== song.video?.youtubeId &&
        (!known ||  new Date(known.date) < new Date(date))
      ) {
        lastVideos.set(songId, { video, date });
      }
    }
  }

  return lastVideos;
}

export {
  findSongVideo,
  formatVideoTime,
  getEmbedUrl,
  getThumbnailUrl,
  getWatchUrl,
  joinVideoTime,
  listLastVideos,
  MAX_VIDEO_START_SECONDS,
  parseVideoTime,
  splitVideoTime,
  YOUTUBE_ID,
};
export type { LastVideo, VideoTime };
