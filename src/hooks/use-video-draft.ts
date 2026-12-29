import { useCallback, useState } from "react";
import { isSameHere, isSameVideo, settleDraft, toVideoChange } from "@/lib/video-draft";
import type { VideoContext, VideoDraft } from "@/lib/video-draft";

/** Holds what someone chose for a song's video until it is saved, and notices when someone else changes that video meanwhile. */
function useVideoDraft(context: VideoContext) {
  const [chosen, setChosen] = useState<{ draft: VideoDraft; seen: VideoContext }>();
  // A choice that was put back must not come alive again when someone else changes the video later.
  const draft = chosen && settleDraft(chosen.draft, chosen.seen) && settleDraft(chosen.draft, context);
  const isSongOutdated =
    draft?.scope === "song" && !isSameVideo(chosen?.seen.songVideo, context.songVideo);
  const isHereOutdated =
    Boolean(draft) && !isSameHere(chosen?.seen.ownVideo, context.ownVideo);

  return {
    context,
    /** The choice that is waiting for a save. */
    draft,
    /** The last choice, also once it is back to what was saved, so that typing on keeps how far it reaches. */
    lastDraft: chosen?.draft,
    /** What a save has to send, or undefined when nothing changed. */
    videoChange: toVideoChange(draft, chosen?.seen),
    /** Whose video changed since the person chose, so that one of the two has to go. */
    clash: isSongOutdated ? ("song" as const) : isHereOutdated ? ("setlist" as const) : undefined,
    onChange: (next: VideoDraft | undefined) =>
      setChosen(next && { draft: next, seen: draft && chosen ? chosen.seen : context }),
    /** Answers one question only, so that a change nobody has asked about yet is asked about next. */
    onKeepMine: () =>
      setChosen(
        chosen && {
          ...chosen,
          seen: isSongOutdated
            ? { ...chosen.seen, songVideo: context.songVideo }
            : { ...chosen.seen, ownVideo: context.ownVideo },
        },
      ),
    /** Starts over, with a choice for a song that has no video yet when one is given. */
    reset: useCallback(
      (first?: VideoDraft) => setChosen(first && { draft: first, seen: {} }),
      [],
    ),
  };
}

type VideoDraftState = ReturnType<typeof useVideoDraft>;

export { useVideoDraft };
export type { VideoDraftState };
