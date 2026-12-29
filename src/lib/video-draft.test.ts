import { describe, expect, it } from "vitest";
import {
  draftLink,
  draftRemoval,
  draftVideo,
  getShownVideo,
  settleDraft,
  toVideoChange,
} from "./video-draft";

const song = { youtubeId: "dQw4w9WgXcQ", startSeconds: 60 };
const other = { youtubeId: "9bZkp7q19f0", startSeconds: 0 };
const third = { youtubeId: "kJQP7kiw5Fk", startSeconds: 0 };

describe("draftLink", () => {
  it("should give a song without a video its first one for every time", () => {
    expect(draftLink(other, undefined, {})).toEqual({ scope: "song", video: other });
  });

  it("should keep another video to this setlist", () => {
    expect(draftLink(other, undefined, { songVideo: song })).toEqual({
      scope: "setlist",
      video: other,
    });
  });

  it("should always change the song on its own page", () => {
    expect(draftLink(other, undefined, { songVideo: song, isSongPage: true })).toEqual({
      scope: "song",
      video: other,
    });
  });

  it("should keep the picked reach when a second link follows the first", () => {
    const everyTime = { scope: "song", video: other } as const;

    expect(draftLink(third, everyTime, { songVideo: song })).toEqual({
      scope: "song",
      video: third,
    });
  });

  it("should keep the start of the video that shows when it is pasted without a time", () => {
    const context = { songVideo: song };
    const draft = draftLink({ ...song, startSeconds: 0 }, undefined, context);

    expect(settleDraft(draft, context)).toBeUndefined();
  });

  it("should go back to the song's video when that one is pasted over the setlist's own", () => {
    const context = { songVideo: song, ownVideo: other };
    const draft = draftLink({ ...song, startSeconds: 0 }, undefined, context);

    expect(settleDraft(draft, context)).toEqual({ scope: "setlist", video: "song" });
  });
});

describe("draftVideo", () => {
  it("should change a start time for this setlist only until the person says otherwise", () => {
    const later = { ...song, startSeconds: 90 };

    expect(draftVideo(later, undefined, { songVideo: song })).toEqual({
      scope: "setlist",
      video: later,
    });
    expect(draftVideo(later, { scope: "song", video: song }, { songVideo: song })).toEqual({
      scope: "song",
      video: later,
    });
  });

  it("should keep the picked reach while typing passes through the saved time", () => {
    const context = { songVideo: other };
    const picked = { scope: "song", video: { ...other, startSeconds: 30 } } as const;
    const cleared = draftVideo(other, picked, context);

    expect(settleDraft(cleared, context)).toBeUndefined();
    expect(draftVideo({ ...other, startSeconds: 45 }, cleared, context).scope).toBe("song");
  });
});

describe("draftRemoval", () => {
  it("should take the video away here only, and everywhere on the song's page", () => {
    expect(draftRemoval({ songVideo: song })).toEqual({ scope: "setlist", video: null });
    expect(draftRemoval({ songVideo: song, ownVideo: other })).toEqual({
      scope: "setlist",
      video: null,
    });
    expect(draftRemoval({ songVideo: song, isSongPage: true })).toEqual({
      scope: "song",
      video: null,
    });
  });

  it("should leave a setlist with no video at all when only the setlist had one", () => {
    const context = { ownVideo: other };

    expect(getShownVideo(draftRemoval(context), context)).toBeUndefined();
  });
});

describe("settleDraft", () => {
  it("should drop a choice that matches what is saved", () => {
    const context = { songVideo: song, ownVideo: other };

    expect(settleDraft({ scope: "setlist", video: other }, context)).toBeUndefined();
    expect(settleDraft({ scope: "song", video: other }, context)).toEqual({
      scope: "song",
      video: other,
    });
  });
});

describe("toVideoChange", () => {
  it("should name the video a change for every time replaces", () => {
    expect(toVideoChange({ scope: "song", video: other }, { songVideo: song })).toEqual({
      scope: "song",
      video: other,
      replaces: song,
      replacesHere: "song",
    });
    expect(toVideoChange({ scope: "song", video: other }, undefined)).toMatchObject({
      replaces: null,
    });
    expect(toVideoChange({ scope: "setlist", video: null }, { ownVideo: song })).toEqual({
      scope: "setlist",
      video: null,
      replacesHere: song,
    });
    expect(toVideoChange({ scope: "setlist", video: "song" }, { ownVideo: null })).toMatchObject({
      replacesHere: null,
    });
    expect(toVideoChange(undefined, { songVideo: song })).toBeUndefined();
  });
});
