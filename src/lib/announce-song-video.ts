import { toast } from "sonner";
import type { SongVideo } from "@/types";

/** Says that a song has another video, or none anymore, with the way back to the one it had. */
function announceSongVideo(
  saved: SongVideo | null,
  onUndo: () => Promise<unknown>,
  title = saved ? "Saved as the song's video" : "The song has no video now",
): void {
  const handleUndo = async () => {
    try {
      await onUndo();
      toast.success("The video is back as it was");
    } catch {
      toast.error("Couldn't undo it. Open the song to change its video.");
    }
  };

  toast.success(title, {
    description: "Upcoming setlists change too, unless they have their own.",
    duration: 15_000,
    action: { label: "Undo", onClick: () => void handleUndo() },
  });
}

export { announceSongVideo };
