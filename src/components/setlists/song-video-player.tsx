import type { ReactNode } from "react";
import { ExternalLinkIcon, PlayIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatVideoTime, getEmbedUrl, getThumbnailUrl, getWatchUrl } from "@/lib/song-video";
import { cn } from "@/lib/utils";
import type { SetlistSong, SongVideo } from "@/types";

/** Names where in the video the song is. */
function describeStart({ startSeconds }: SongVideo): string {
  return startSeconds > 0 ? `Starts at ${formatVideoTime(startSeconds)}` : "Starts at the beginning";
}

/** Plays a song's video from where the song starts. */
function SongVideoFrame({
  video,
  title,
  className,
}: {
  video: SongVideo;
  title: string;
  className?: string;
}) {
  return (
    <iframe
      key={`${video.youtubeId} ${video.startSeconds}`}
      src={getEmbedUrl(video)}
      title={`Video of ${title}`}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
      // YouTube refuses to play in a page that does not say which site it is.
      referrerPolicy="strict-origin-when-cross-origin"
      className={cn("aspect-video rounded-md bg-surface-sunken", className)}
    />
  );
}

/** Shows a video's still picture, which starts the video on a tap. */
function SongVideoPicture({ video, onPlay }: { video: SongVideo; onPlay: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Play from ${formatVideoTime(video.startSeconds)}`}
      onClick={onPlay}
      className="relative aspect-video w-32 shrink-0 overflow-hidden rounded-md border border-hairline bg-surface-sunken focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base"
    >
      <img src={getThumbnailUrl(video)} alt="" className="h-full w-full object-cover" />
      <span className="absolute inset-0 m-auto inline-flex h-9 w-9 items-center justify-center rounded-full bg-[oklch(0%_0_0/0.65)] text-white">
        <PlayIcon className="ml-0.5 h-4 w-4 fill-current" strokeWidth={1.75} />
      </span>
    </button>
  );
}

/** Leads to the same moment on YouTube, for a video that can't play here or someone who wants the app. */
function OpenInYoutube({ video, className }: { video: SongVideo; className?: string }) {
  return (
    <Button asChild variant="outline" className={className}>
      <a href={getWatchUrl(video)} target="_blank" rel="noreferrer">
        <ExternalLinkIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
        Open in YouTube
      </a>
    </Button>
  );
}

/** Shows a setlist song's video over the setlist. */
function SongVideoDialog({
  song,
  onClose,
}: {
  song: SetlistSong | undefined;
  onClose: () => void;
}) {
  return (
    <Dialog open={Boolean(song?.video)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-2xl">
        {song?.video ? (
          <>
            <DialogHeader className="pr-8">
              <DialogTitle className="truncate">{song.song.title}</DialogTitle>
              <DialogDescription>{describeStart(song.video)}</DialogDescription>
            </DialogHeader>
            <SongVideoFrame video={song.video} title={song.song.title} className="w-full" />
            <OpenInYoutube video={song.video} className="justify-self-end" />
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Shows a song's video above its chart, where it hides none of the chart. */
function SongVideoDock({
  video,
  title,
  onHide,
}: {
  video: SongVideo;
  title: string;
  onHide: () => void;
}): ReactNode {
  return (
    <section
      aria-label="Video"
      className="flex shrink-0 items-start gap-3 border-b border-hairline bg-surface-base p-2 max-[559px]:flex-col max-[559px]:items-center max-[559px]:gap-1"
    >
      {/* YouTube asks for a player of at least 200 by 200. */}
      <SongVideoFrame video={video} title={title} className="h-[200px] max-w-full" />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1 pt-1 max-[559px]:w-full max-[559px]:flex-row max-[559px]:justify-between max-[559px]:pt-0">
        <div className="min-w-0 pr-12 max-[559px]:hidden">
          <p className="truncate text-title text-fg">{title}</p>
          <p className="text-label text-fg-muted">{describeStart(video)}</p>
        </div>
        <OpenInYoutube video={video} className="min-[560px]:mt-2" />
        <Button type="button" variant="ghost" onClick={onHide}>
          Hide video
        </Button>
      </div>
    </section>
  );
}

export { describeStart, SongVideoDialog, SongVideoDock, SongVideoFrame, SongVideoPicture };
