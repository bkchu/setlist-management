import { describe, expect, it } from "vitest";
import type { Setlist, SetlistSong, SongVideo } from "@/types";
import {
  findSongVideo,
  formatVideoTime,
  getEmbedUrl,
  getWatchUrl,
  listLastVideos,
  joinVideoTime,
  parseVideoTime,
  splitVideoTime,
} from "./song-video";

const YOUTUBE_ID = "dQw4w9WgXcQ";

describe("findSongVideo", () => {
  it.each([
    `https://www.youtube.com/watch?v=${YOUTUBE_ID}`,
    `https://m.youtube.com/watch?app=desktop&v=${YOUTUBE_ID}&feature=share`,
    `https://music.youtube.com/watch?v=${YOUTUBE_ID}&si=abc`,
    `https://youtu.be/${YOUTUBE_ID}?si=AbC-123`,
    `youtu.be/${YOUTUBE_ID}`,
    `https://www.youtube.com/live/${YOUTUBE_ID}?feature=shared`,
    `https://youtube.com/shorts/${YOUTUBE_ID}`,
    `https://www.youtube.com/embed/${YOUTUBE_ID}`,
    `Listen to this one (https://youtu.be/${YOUTUBE_ID}).`,
  ])("should find the video in %s", (text) => {
    expect(findSongVideo(text)).toEqual({ youtubeId: YOUTUBE_ID, startSeconds: 0 });
  });

  it.each([
    ["?t=1234", 1234],
    ["?si=abc&t=1234s", 1234],
    ["?t=20m34s", 1234],
    ["?t=1h2m3s", 3723],
    ["?t=20m", 1200],
    ["?start=90", 90],
    ["#t=1m30s", 90],
  ])("should start at the time in %s", (suffix, startSeconds) => {
    expect(findSongVideo(`https://youtu.be/${YOUTUBE_ID}${suffix}`)?.startSeconds).toBe(
      startSeconds,
    );
  });

  it.each([
    [`Way Maker https://youtu.be/${YOUTUBE_ID} starts at 20:34`, 1234],
    [`1:02:03 https://youtu.be/${YOUTUBE_ID}`, 3723],
    [`Practice is at 7:30 pm https://youtu.be/${YOUTUBE_ID}`, 0],
    [`Verse at 20:34, bridge at 22:10 https://youtu.be/${YOUTUBE_ID}`, 0],
    [`Not from 5:00 https://youtu.be/${YOUTUBE_ID}?t=90`, 90],
  ])("should read the time around the link in %s", (text, startSeconds) => {
    expect(findSongVideo(text)?.startSeconds).toBe(startSeconds);
  });

  it.each([
    "",
    "Way Maker",
    "https://vimeo.com/123456",
    "https://www.youtube.com/@bethel",
    "https://www.youtube.com/playlist?list=PL123",
    `https://notyoutube.com/watch?v=${YOUTUBE_ID}`,
    "https://youtu.be/tooshort",
  ])("should find nothing in %s", (text) => {
    expect(findSongVideo(text)).toBeUndefined();
  });
});

describe("video times", () => {
  it.each([
    [0, "0:00"],
    [245, "4:05"],
    [1234, "20:34"],
    [3723, "1:02:03"],
  ])("should write %i seconds as %s", (seconds, text) => {
    expect(formatVideoTime(seconds)).toBe(text);
  });

  it.each([
    [0, { hours: "", minutes: "", seconds: "" }],
    [1200, { hours: "", minutes: "20", seconds: "" }],
    [3723, { hours: "1", minutes: "2", seconds: "3" }],
  ])("should split %i seconds into boxes and back", (seconds, time) => {
    expect(splitVideoTime(seconds)).toEqual(time);
    expect(joinVideoTime(time)).toBe(seconds);
  });

  it("should carry 75 minutes over to the hours", () => {
    const seconds = joinVideoTime({ hours: "", minutes: "75", seconds: "" });

    expect(splitVideoTime(seconds)).toEqual({ hours: "1", minutes: "15", seconds: "" });
  });

  it.each([
    ["20:34", 1234],
    [" 1:02:03 ", 3723],
    ["20", undefined],
    ["20:34 pm", undefined],
  ])("should read a pasted %s as %s", (text, seconds) => {
    expect(parseVideoTime(text)).toBe(seconds);
  });
});

describe("video links", () => {
  it("should open YouTube and the player at the same second", () => {
    const video = { youtubeId: YOUTUBE_ID, startSeconds: 1234 };

    expect(getWatchUrl(video)).toBe(`https://www.youtube.com/watch?v=${YOUTUBE_ID}&t=1234s`);
    expect(getEmbedUrl(video)).toContain("start=1234");
  });
});

describe("listLastVideos", () => {
  const toSetlist = (setlistId: string, date: string, video?: SongVideo, songVideo?: SongVideo) =>
    ({
      id: setlistId,
      date,
      songs: [{ songId: "song-1", video, song: { video: songVideo } } as SetlistSong],
    }) as Setlist;
  const older = { youtubeId: YOUTUBE_ID, startSeconds: 10 };
  const newer = { youtubeId: YOUTUBE_ID, startSeconds: 20 };

  it("should pick the video from the latest other setlist that has one", () => {
    const lastVideos = listLastVideos(
      [
        toSetlist("old", "2026-11-01T10:00:00.000Z", older),
        toSetlist("recent", "2026-12-14T10:00:00.000Z", newer),
        toSetlist("without", "2026-12-21T10:00:00.000Z"),
        toSetlist("current", "2026-12-28T10:00:00.000Z", older),
      ],
      "current",
    );

    expect(lastVideos.get("song-1")).toEqual({ video: newer, date: "2026-12-14T10:00:00.000Z" });
  });

  it("should skip the video the song has now, which is no other one to go back to", () => {
    const current = { youtubeId: "9bZkp7q19f0", startSeconds: 0 };
    const lastVideos = listLastVideos(
      [
        toSetlist("old", "2026-11-01T10:00:00.000Z", older, current),
        toSetlist("recent", "2026-12-14T10:00:00.000Z", current, current),
      ],
      undefined,
    );

    expect(lastVideos.get("song-1")?.video).toEqual(older);
  });
});
