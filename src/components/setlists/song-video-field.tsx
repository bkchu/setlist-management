import { useId, useState } from "react";
import { PlayIcon } from "lucide-react";
import { SongVideoFrame } from "@/components/setlists/song-video-player";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDayWithYear } from "@/lib/dates";
import {
  findSongVideo,
  formatVideoTime,
  getThumbnailUrl,
  maskVideoTime,
  parseVideoTime,
} from "@/lib/song-video";
import type { LastVideo } from "@/lib/song-video";
import type { SongVideo } from "@/types";

interface SongVideoFieldProps {
  video: SongVideo | undefined;
  onChange: (video: SongVideo | undefined) => void;
  songTitle: string;
  /** The video the song had in an earlier setlist, offered while there is none here. */
  lastVideo?: LastVideo;
}

/** Shows the picked video, plays it on a tap, and lets the person set where the song starts. */
function PickedVideo({
  video,
  onChange,
  songTitle,
}: {
  video: SongVideo;
  onChange: (video: SongVideo | undefined) => void;
  songTitle: string;
}) {
  const timeId = useId();
  const [typedTime, setTypedTime] = useState<string>();
  const [isPlaying, setIsPlaying] = useState(false);

  const handleTimeChange = (typed: string) => {
    const masked = maskVideoTime(typed);

    setIsPlaying(false);
    setTypedTime(masked);
    onChange({ ...video, startSeconds: parseVideoTime(masked) });
  };

  return (
    <div className="flex flex-col gap-3">
      {isPlaying ? <SongVideoFrame video={video} title={songTitle} className="w-full" /> : null}
      <div className="flex items-center gap-3">
        {isPlaying ? null : (
          <button
            type="button"
            aria-label={`Play from ${formatVideoTime(video.startSeconds)}`}
            onClick={() => setIsPlaying(true)}
            className="relative aspect-video w-32 shrink-0 overflow-hidden rounded-md border border-hairline bg-surface-sunken focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-surface-overlay"
          >
            <img src={getThumbnailUrl(video)} alt="" className="h-full w-full object-cover" />
            <span className="absolute inset-0 m-auto inline-flex h-9 w-9 items-center justify-center rounded-full bg-[oklch(0%_0_0/0.65)] text-white">
              <PlayIcon className="ml-0.5 h-4 w-4 fill-current" strokeWidth={1.75} />
            </span>
          </button>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <label htmlFor={timeId} className="text-label text-fg-muted">
            Song starts at
          </label>
          <div className="flex items-center gap-1">
            <Input
              id={timeId}
              inputMode="numeric"
              autoComplete="off"
              value={typedTime ?? (video.startSeconds > 0 ? formatVideoTime(video.startSeconds) : "")}
              onChange={(eventArgs) => handleTimeChange(eventArgs.target.value)}
              onBlur={() => setTypedTime(undefined)}
              placeholder="0:00"
              className="w-24 font-mono"
            />
            <Button type="button" variant="ghost" onClick={() => onChange(undefined)}>
              Remove
            </Button>
          </div>
        </div>
      </div>
      {video.startSeconds === 0 ? (
        <p className="text-label text-fg-muted">
          If this is a whole worship set, type the time this song starts.
        </p>
      ) : null}
    </div>
  );
}

/** Takes a YouTube link for a song, alone or inside a pasted message, and shows what it found. */
function SongVideoField({ video, onChange, songTitle, lastVideo }: SongVideoFieldProps) {
  const linkId = useId();
  const [draft, setDraft] = useState("");
  const [hasNoLink, setHasNoLink] = useState(false);

  const handleDraftChange = (text: string, isPaste: boolean) => {
    const found = findSongVideo(text);

    setDraft(found ? "" : text);
    setHasNoLink(isPaste && !found && text.trim() !== "");

    if (found) {
      onChange(found);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={linkId}>YouTube link</Label>
      {video ? (
        <PickedVideo
          key={video.youtubeId}
          video={video}
          onChange={onChange}
          songTitle={songTitle}
        />
      ) : (
        <>
          <Input
            id={linkId}
            type="text"
            inputMode="url"
            autoComplete="off"
            value={draft}
            onPaste={(eventArgs) => {
              eventArgs.preventDefault();
              handleDraftChange(eventArgs.clipboardData.getData("text"), true);
            }}
            onChange={(eventArgs) => handleDraftChange(eventArgs.target.value, false)}
            onBlur={() => setHasNoLink(draft.trim() !== "")}
            aria-invalid={hasNoLink || undefined}
            aria-describedby={hasNoLink ? `${linkId}-error` : undefined}
            placeholder="Paste the link or the whole message"
          />
          {hasNoLink ? (
            <p id={`${linkId}-error`} role="alert" className="text-label text-coral">
              Couldn't find a YouTube video in that. In YouTube, tap Share, copy the link, then paste it here.
            </p>
          ) : null}
          {lastVideo ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => onChange(lastVideo.video)}
            >
              <PlayIcon className="h-3 w-3" strokeWidth={1.75} />
              Use the link from {formatDayWithYear(new Date(lastVideo.date), "MMM d")}
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}

export { SongVideoField };
