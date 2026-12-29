import { useRef, useState } from "react";
import { Loader2Icon, PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { SongVideoField } from "@/components/setlists/song-video-field";
import { describeStart, SongVideoFrame, SongVideoPicture } from "@/components/setlists/song-video-player";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSaveProblem } from "@/hooks/use-save-problem";
import { useVideoDraft } from "@/hooks/use-video-draft";
import { describeSaveError } from "@/lib/server-fn-error";
import type { LastVideo } from "@/lib/song-video";
import type { Song, SongVideo, SongVideoChange } from "@/types";

interface SongVideoSectionProps {
  song: Song;
  /** Another video the song had in an earlier setlist. */
  lastVideo?: LastVideo;
  /** Rejects when the change was not saved. */
  onSave: (videoChange: SongVideoChange) => Promise<unknown>;
  /** Tells the person it is saved and offers the way back to the video it replaced. */
  onSaved: (saved: SongVideo | null, replaced: SongVideo | null) => void;
}

/** Shows the video a song has in every setlist, and changes it. */
function SongVideoSection({ song, lastVideo, onSave, onSaved }: SongVideoSectionProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const { video } = song;
  const state = useVideoDraft({ songVideo: video, isSongPage: true });
  const { videoChange, reset } = state;
  const { problem, setProblem } = useSaveProblem(Boolean(state.clash));
  const editRef = useRef<HTMLButtonElement>(null);

  const handleOpen = () => {
    toast.dismiss();
    setIsPlaying(false);
    reset();
    setProblem("");
    setIsEditing(true);
  };

  const handleSave = async () => {
    if (videoChange?.scope !== "song") {
      setIsEditing(false);
      return;
    }

    setIsSaving(true);
    setProblem("");

    try {
      await onSave({ video: videoChange.video, replaces: videoChange.replaces });
      setIsEditing(false);
      onSaved(videoChange.video, videoChange.replaces);
    } catch (error) {
      setProblem(describeSaveError(error, "Couldn't save the video. Try again."));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <div className="mb-3 text-label uppercase tracking-wide text-fg-dim">Video</div>
      {video ? (
        <div className="flex flex-col gap-3">
          {isPlaying ? (
            <SongVideoFrame video={video} title={song.title} className="w-full max-w-2xl" />
          ) : null}
          <div className="flex items-center gap-3">
            {isPlaying ? null : <SongVideoPicture video={video} onPlay={() => setIsPlaying(true)} />}
            <div className="flex min-w-0 flex-col items-start gap-2">
              <p className="text-body text-fg-muted">
                {describeStart(video)}. Shows every time you use this song.
              </p>
              <Button ref={editRef} type="button" variant="outline" size="sm" onClick={handleOpen}>
                Edit video
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <Button ref={editRef} type="button" variant="outline" size="sm" onClick={handleOpen}>
          <PlusIcon className="h-3 w-3" strokeWidth={1.75} />
          Add a YouTube link
        </Button>
      )}

      <Dialog open={isEditing} onOpenChange={(open) => !isSaving && setIsEditing(open)}>
        <DialogContent
          // Its height changes with every step, which would move a centered one under the finger.
          className="top-[8dvh] max-h-[84dvh] w-[calc(100vw-2rem)] max-w-md translate-y-0 overflow-y-auto"
          // A tap beside the dialog is easy to make by accident, and would drop what was changed.
          onInteractOutside={(eventArgs) => videoChange && eventArgs.preventDefault()}
          // The button that opened this one may be gone, once there is a video or no longer one.
          onCloseAutoFocus={(eventArgs) => {
            eventArgs.preventDefault();
            editRef.current?.focus();
          }}
          closeProps={{ className: "hidden" }}
        >
          <DialogHeader>
            <DialogTitle className="truncate">{song.title}</DialogTitle>
            <DialogDescription>The whole team sees these changes.</DialogDescription>
          </DialogHeader>
          <SongVideoField state={state} songTitle={song.title} lastVideo={lastVideo} />
          {problem ? (
            <p role="alert" className="text-body text-coral">
              {problem}
            </p>
          ) : null}
          <div className="flex items-center justify-end gap-1.5">
            <DialogClose asChild>
              <Button type="button" variant="ghost" disabled={isSaving}>
                Cancel
              </Button>
            </DialogClose>
            <Button onClick={handleSave} disabled={isSaving || Boolean(state.clash)}>
              {isSaving ? (
                <>
                  <Loader2Icon className="h-3 w-3 animate-spin" strokeWidth={1.75} />
                  Saving
                </>
              ) : (
                "Save changes"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export { SongVideoSection };
