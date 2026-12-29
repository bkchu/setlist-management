import { useId, useState } from "react";
import type { ClipboardEvent, ReactNode } from "react";
import {
  describeStart,
  SongVideoFrame,
  SongVideoPicture,
} from "@/components/setlists/song-video-player";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { VideoDraftState } from "@/hooks/use-video-draft";
import { formatDayWithYear } from "@/lib/dates";
import { isPast } from "@/lib/setlist-keys";
import {
  findSongVideo,
  formatVideoTime,
  getThumbnailUrl,
  joinVideoTime,
  parseVideoTime,
  splitVideoTime,
} from "@/lib/song-video";
import type { LastVideo, VideoTime } from "@/lib/song-video";
import { cn } from "@/lib/utils";
import { draftLink, draftRemoval, draftVideo, getShownVideo } from "@/lib/video-draft";
import type { VideoDraft } from "@/lib/video-draft";
import type { SongVideo } from "@/types";

const TIME_BOXES: Array<{ unit: keyof VideoTime; name: string; label: string }> = [
  { unit: "hours", name: "Hours", label: "hr" },
  { unit: "minutes", name: "Minutes", label: "min" },
  { unit: "seconds", name: "Seconds", label: "sec" },
];

interface SongVideoFieldProps {
  state: VideoDraftState;
  songTitle: string;
  /** Another video the song had in an earlier setlist, offered wherever a link can be pasted. */
  lastVideo?: LastVideo;
}

/** Offers a video by its picture and start time, so nobody has to guess which one a tap brings back. */
function VideoOption({
  label,
  video,
  onPick,
}: {
  label: string;
  /** Missing when the option is to have no video. */
  video?: SongVideo;
  onPick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onPick}
      className="h-auto w-full justify-start gap-3 p-1.5 pr-3.5 text-left touch:h-auto touch:p-1.5"
    >
      {video ? (
        <img
          src={getThumbnailUrl(video)}
          alt=""
          className="aspect-video h-10 shrink-0 rounded-[5px] bg-surface-sunken object-cover"
        />
      ) : null}
      <span className={cn("flex min-w-0 flex-col", !video && "px-2 py-0.5")}>
        <span>{label}</span>
        <span className="text-label font-normal text-fg-muted">
          {video ? describeStart(video) : "No video"}
        </span>
      </span>
    </Button>
  );
}

/** Shows a question to whoever was refused at the save button, which is further down. */
const bringIntoView = (box: HTMLElement | null) => box?.scrollIntoView?.({ block: "nearest" });

/** Asks which video to keep when two people changed it at the same time. */
function VideoClash({
  place,
  theirs,
  mine,
  onKeepTheirs,
  onKeepMine,
}: {
  place: "song" | "setlist";
  theirs?: SongVideo;
  mine?: SongVideo;
  onKeepTheirs: () => void;
  onKeepMine: () => void;
}) {
  return (
    <div ref={bringIntoView} className="flex flex-col gap-2">
      <p className="text-body text-fg">
        Someone else just changed this song's video. Pick the one to use{" "}
        {place === "song" ? "every time" : "in this setlist"}.
      </p>
      <VideoOption label="Use theirs" video={theirs} onPick={onKeepTheirs} />
      <VideoOption label="Use mine" video={mine} onPick={onKeepMine} />
    </div>
  );
}

/** Shows the picked video, plays it on a tap, and lets the person set where the song starts. */
function PickedVideo({
  video,
  onStartChange,
  songTitle,
  children,
}: {
  video: SongVideo;
  onStartChange: (startSeconds: number) => void;
  songTitle: string;
  children: ReactNode;
}) {
  const timeId = useId();
  const [typedTime, setTypedTime] = useState<VideoTime>();
  const [isPlaying, setIsPlaying] = useState(false);
  const time = typedTime ?? splitVideoTime(video.startSeconds);

  const handleTimeChange = (unit: keyof VideoTime, typed: string) => {
    const next = { ...time, [unit]: typed.replace(/\D/g, "").slice(0, 2) };

    setIsPlaying(false);
    setTypedTime(next);
    onStartChange(joinVideoTime(next));
  };

  const handleTimePaste = (eventArgs: ClipboardEvent<HTMLInputElement>) => {
    const startSeconds = parseVideoTime(eventArgs.clipboardData.getData("text"));

    if (startSeconds !== undefined) {
      eventArgs.preventDefault();
      setIsPlaying(false);
      setTypedTime(undefined);
      onStartChange(startSeconds);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {isPlaying ? <SongVideoFrame video={video} title={songTitle} className="w-full" /> : null}
      <div className="flex items-center gap-3">
        {isPlaying ? null : <SongVideoPicture video={video} onPlay={() => setIsPlaying(true)} />}
        <div className={cn("flex min-w-0", isPlaying ? "gap-2" : "flex-col items-stretch gap-1.5")}>{children}</div>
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
    </div>
  );
}

/** Takes a YouTube link, alone or inside a pasted message. */
function LinkBox({
  linkId,
  onFound,
  lastVideo,
  current,
  onCancel,
}: {
  linkId: string;
  onFound: (video: SongVideo) => void;
  lastVideo?: LastVideo;
  /** The video that is there, to go back to. */
  current?: SongVideo;
  onCancel: () => void;
}) {
  const [text, setText] = useState("");
  const [hasNoLink, setHasNoLink] = useState(false);

  const handleTextChange = (next: string, isPaste: boolean) => {
    const found = findSongVideo(next);

    setText(found ? "" : next);
    setHasNoLink(isPaste && !found && next.trim() !== "");

    if (found) {
      onFound(found);
    }
  };

  return (
    <>
      <Input
        id={linkId}
        type="text"
        inputMode="url"
        autoComplete="off"
        autoFocus={Boolean(current)}
        value={text}
        onPaste={(eventArgs) => {
          eventArgs.preventDefault();
          handleTextChange(eventArgs.clipboardData.getData("text"), true);
        }}
        onChange={(eventArgs) => handleTextChange(eventArgs.target.value, false)}
        onBlur={() => setHasNoLink(text.trim() !== "")}
        aria-invalid={hasNoLink || undefined}
        aria-describedby={hasNoLink ? `${linkId}-error` : undefined}
        placeholder="Paste the link or the whole message"
      />
      {hasNoLink ? (
        <p id={`${linkId}-error`} role="alert" className="text-label text-coral">
          Couldn't find a YouTube video in that. In YouTube, tap Share, copy the link, then paste it here.
        </p>
      ) : null}
      {current ? (
        <VideoOption label="Keep current video" video={current} onPick={onCancel} />
      ) : null}
      {lastVideo ? (
        <VideoOption
          label={`Use the video ${isPast(lastVideo) ? "played" : "from"} ${formatDayWithYear(new Date(lastVideo.date), "MMM d")}`}
          video={lastVideo.video}
          onPick={() => onFound(lastVideo.video)}
        />
      ) : null}
    </>
  );
}

/** Says what other setlists do when the video, or its removal, counts here only or for the song. */
function describeReach(
  scope: VideoDraft["scope"],
  video: SongVideo | undefined,
  songVideo: SongVideo | undefined,
  isSaved: boolean,
): string {
  if (scope === "song") {
    return video
      ? "This becomes the song's video. Upcoming setlists change too, unless they have their own. Past ones stay the same."
      : "Upcoming setlists lose it too, unless they have their own. Past ones keep it.";
  }

  if (!songVideo) {
    return "Other setlists have no video for this song.";
  }

  if (video?.youtubeId === songVideo.youtubeId) {
    return `Other setlists still start at ${formatVideoTime(songVideo.startSeconds)}.`;
  }

  return isSaved
    ? "Other setlists use the song's video."
    : "Other setlists keep the video they have now.";
}

/** Asks whether a change of the video is for one setlist or for every time the song is used, the way markings on a chart do. */
function ScopeSwitch({
  scope,
  label,
  onChange,
}: {
  scope: VideoDraft["scope"];
  label: string;
  onChange: (scope: VideoDraft["scope"]) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="mt-1 flex rounded-md border border-hairline bg-surface-sunken p-0.5"
    >
      {(["setlist", "song"] as const).map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={scope === option}
          onClick={() => onChange(option)}
          className={cn(
            "h-8 flex-1 rounded-[5px] px-3 text-body transition-colors duration-fast ease-out-quart touch:h-11 focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey",
            scope === option
              ? "bg-fg font-medium text-surface-base"
              : "text-fg-muted hover:text-fg",
          )}
        >
          {option === "song" ? "Every time" : "Only this setlist"}
        </button>
      ))}
    </div>
  );
}

/** Shows a song's YouTube video and takes another one, a start time or its removal, for one setlist or for every time. */
function SongVideoField({ state, songTitle, lastVideo }: SongVideoFieldProps) {
  const { context, draft, lastDraft, clash, onChange, onKeepMine, reset } = state;
  const { songVideo, ownVideo, isSongPage } = context;
  const linkId = useId();
  const [isChanging, setIsChanging] = useState(false);
  const shown = getShownVideo(draft, context);
  const scope = draft?.scope ?? (ownVideo ? "setlist" : "song");
  const isFirst = !songVideo && !ownVideo;
  const isRemoved = Boolean(draft) && !shown && !isFirst;
  const hasSwitch =
    !isSongPage &&
    !isFirst &&
    (draft ? draft.video !== "song" && (Boolean(shown) || !ownVideo) : Boolean(ownVideo));
  const canFollowSong =
    !isSongPage && Boolean(songVideo) && ownVideo !== undefined && (!draft || !shown);
  const otherVideo = lastVideo?.video.youtubeId === shown?.youtubeId ? undefined : lastVideo;

  const handleFound = (found: SongVideo) => {
    setIsChanging(false);
    onChange(draftLink(found, lastDraft, context));
  };

  /** Says in one line where the video that shows, or its removal, counts. */
  const describe = () => {
    if (!shown && !isRemoved) {
      return ownVideo === null && songVideo ? "No video in this setlist." : "";
    }

    if (draft?.video === "song" && !songVideo) {
      return "";
    }

    return draft?.video === "song" || (scope === "song" && (!draft || isFirst))
      ? "Shows every time you use this song."
      : describeReach(scope, shown, songVideo, !draft);
  };

  if (clash) {
    return (
      <div className="flex flex-col gap-2">
        <Label>YouTube video</Label>
        <VideoClash
          place={clash}
          theirs={clash === "song" ? songVideo : getShownVideo(undefined, context)}
          mine={shown}
          onKeepTheirs={() => reset()}
          onKeepMine={onKeepMine}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={shown && !isChanging ? undefined : linkId}>YouTube video</Label>
      {shown && !isChanging ? (
        <PickedVideo
          key={shown.youtubeId}
          video={shown}
          onStartChange={(startSeconds) =>
            onChange(draftVideo({ ...shown, startSeconds }, lastDraft, context))
          }
          songTitle={songTitle}
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsChanging(true)}
          >
            Change video
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange(draft ? undefined : draftRemoval(context))}
          >
            {draft && !isFirst ? "Undo change" : "Remove"}
          </Button>
        </PickedVideo>
      ) : null}
      {isRemoved ? (
        <div className="flex items-center justify-between gap-2">
          <p className="text-body text-fg">The video goes away when you save.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={() => onChange(undefined)}
          >
            Undo change
          </Button>
        </div>
      ) : null}
      {isChanging || (!shown && !isRemoved) ? (
        <LinkBox
          linkId={linkId}
          onFound={handleFound}
          lastVideo={otherVideo}
          current={shown}
          onCancel={() => setIsChanging(false)}
        />
      ) : null}
      {hasSwitch && !isChanging ? (
        <ScopeSwitch
          scope={scope}
          label={shown ? "Where to use this video" : "Where to remove it"}
          onChange={(next) =>
            onChange({ scope: next, video: draft ? draft.video : (ownVideo ?? null) })
          }
        />
      ) : null}
      <p role="status" className="text-body text-fg empty:hidden">
        {isChanging && shown ? "The current video stays until you pick another." : describe()}
      </p>
      {canFollowSong && !isChanging ? (
        <VideoOption
          label="Use the song's video"
          video={songVideo}
          onPick={() => onChange({ scope: "setlist", video: "song" })}
        />
      ) : null}
    </div>
  );
}

export { SongVideoField };
