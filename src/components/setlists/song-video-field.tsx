import { useId, useState } from "react";
import type { ClipboardEvent } from "react";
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
  joinVideoTime,
  parseVideoTime,
  splitVideoTime,
} from "@/lib/song-video";
import type { LastVideo, VideoTime } from "@/lib/song-video";
import type { SongVideo } from "@/types";

const TIME_BOXES: Array<{ unit: keyof VideoTime; name: string; label: string }> = [
  { unit: "hours", name: "Hours", label: "hr" },
  { unit: "minutes", name: "Minutes", label: "min" },
  { unit: "seconds", name: "Seconds", label: "sec" },
];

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
  const [typedTime, setTypedTime] = useState<VideoTime>();
  const [isPlaying, setIsPlaying] = useState(false);

  const time = typedTime ?? splitVideoTime(video.startSeconds);

  const handleTimeChange = (unit: keyof VideoTime, typed: string) => {
    const next = { ...time, [unit]: typed.replace(/\D/g, "").slice(0, 2) };

    setIsPlaying(false);
    setTypedTime(next);
    onChange({ ...video, startSeconds: joinVideoTime(next) });
  };

  const handleTimePaste = (eventArgs: ClipboardEvent<HTMLInputElement>) => {
    const startSeconds = parseVideoTime(eventArgs.clipboardData.getData("text"));

    if (startSeconds !== undefined) {
      eventArgs.preventDefault();
      setIsPlaying(false);
      setTypedTime(undefined);
      onChange({ ...video, startSeconds });
    }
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
        <Button type="button" variant="ghost" onClick={() => onChange(undefined)}>
          Remove
        </Button>
      </div>
      <div role="group" aria-labelledby={timeId} className="flex flex-col gap-1.5">
        <p id={timeId} className="text-label text-fg-muted">
          Song starts at
        </p>
        <div className="flex items-center gap-3">
          {TIME_BOXES.map(({ unit, name, label }) => (
            <label key={unit} className="flex items-center gap-1.5 text-body text-fg-muted">
              <Input
                aria-label={name}
                inputMode="numeric"
                autoComplete="off"
                value={time[unit]}
                onChange={(eventArgs) => handleTimeChange(unit, eventArgs.target.value)}
                onPaste={handleTimePaste}
                onFocus={(eventArgs) => eventArgs.target.select()}
                onBlur={() => setTypedTime(undefined)}
                placeholder="0"
                className="w-12 px-0 text-center font-mono"
              />
              {label}
            </label>
          ))}
        </div>
      </div>
      {video.startSeconds === 0 ? (
        <p className="text-label text-fg-muted">
          If this is a whole worship set, set the time this song starts.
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
