import type { SetlistVideoChange, SongVideo } from "@/types";

/** What someone chose for a song's video but has not saved; `null` takes it away and `"song"` goes back to the song's own. */
type VideoDraft = { scope: "setlist" | "song"; video: SongVideo | null | "song" };
/** What the video field starts from. */
type VideoContext = {
  /** The video the song has in every setlist without its own. */
  songVideo?: SongVideo;
  /** The setlist's own video as it was saved: `null` for none here, missing when it follows the song. */
  ownVideo?: SongVideo | null;
  /** The song's own page has no setlist to make an exception for. */
  isSongPage?: boolean;
};

/** Tells whether two videos are the same one from the same second. */
function isSameVideo(one: SongVideo | null | undefined, other: SongVideo | null | undefined) {
  return one?.youtubeId === other?.youtubeId && one?.startSeconds === other?.startSeconds;
}

/** Tells whether a setlist does the same with a song's video: its own, none, or following the song. */
function isSameHere(one: VideoContext["ownVideo"], other: VideoContext["ownVideo"]) {
  return (one === undefined) === (other === undefined) && isSameVideo(one, other);
}

/** Finds the video someone looks at: the one they chose, or else the saved one. */
function getShownVideo(
  draft: VideoDraft | undefined,
  { songVideo, ownVideo }: VideoContext,
): SongVideo | undefined {
  const picked = draft ? draft.video : ownVideo === undefined ? "song" : ownVideo;

  return picked === "song" ? songVideo : (picked ?? undefined);
}

/** Drops a choice that comes down to what is saved already, so there is nothing to ask or save. */
function settleDraft(
  draft: VideoDraft | undefined,
  { songVideo, ownVideo }: VideoContext,
): VideoDraft | undefined {
  if (!draft) {
    return undefined;
  }

  const { scope, video } = draft;

  if (scope === "song") {
    return ownVideo === undefined && video !== "song" && isSameVideo(video, songVideo)
      ? undefined
      : draft;
  }

  const next = video && video !== "song" && isSameVideo(video, songVideo) ? "song" : video;
  const isSaved =
    next === "song" ? ownVideo === undefined : ownVideo !== undefined && isSameVideo(next, ownVideo);

  return isSaved ? undefined : { scope, video: next };
}

/** Takes another video or start time. It counts for this setlist only until the person says otherwise, except for a song's first video. */
function draftVideo(
  video: SongVideo,
  draft: VideoDraft | undefined,
  { songVideo, ownVideo, isSongPage }: VideoContext,
): VideoDraft {
  const usual = isSongPage || (!songVideo && !ownVideo) ? "song" : "setlist";

  return { scope: draft?.video && draft.video !== "song" ? draft.scope : usual, video };
}

/** Takes a pasted link, where a known video without a time keeps the time it had. */
function draftLink(
  found: SongVideo,
  draft: VideoDraft | undefined,
  context: VideoContext,
): VideoDraft {
  const known = [getShownVideo(draft, context), context.songVideo].find(
    (video) => video?.youtubeId === found.youtubeId,
  );

  return draftVideo(
    { ...found, startSeconds: found.startSeconds || (known?.startSeconds ?? 0) },
    draft,
    context,
  );
}

/** Takes the video away, from this setlist unless it's the song's own page. */
function draftRemoval({ songVideo, ownVideo, isSongPage }: VideoContext): VideoDraft {
  if (isSongPage) {
    return { scope: "song", video: null };
  }

  // Without its own video the setlist has none, as long as the song has none either.
  return { scope: "setlist", video: ownVideo && !songVideo ? "song" : null };
}

/** Turns a choice into what the server is asked to do; `seen` is what the song and the setlist had when the person chose. */
function toVideoChange(
  draft: VideoDraft | undefined,
  seen: VideoContext = {},
): SetlistVideoChange | undefined {
  if (!draft) {
    return undefined;
  }

  const replacesHere = seen.ownVideo === undefined ? "song" : seen.ownVideo;

  if (draft.scope === "setlist" || draft.video === "song") {
    return { scope: "setlist", video: draft.video, replacesHere };
  }

  return { scope: "song", video: draft.video, replaces: seen.songVideo ?? null, replacesHere };
}

export {
  draftLink,
  draftRemoval,
  draftVideo,
  getShownVideo,
  isSameHere,
  isSameVideo,
  settleDraft,
  toVideoChange,
};
export type { VideoContext, VideoDraft };
