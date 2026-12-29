import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SongVideoField } from "@/components/setlists/song-video-field";
import { useVideoDraft } from "@/hooks/use-video-draft";
import type { VideoDraftState } from "@/hooks/use-video-draft";
import type { VideoContext } from "@/lib/video-draft";

const YOUTUBE_ID = "dQw4w9WgXcQ";
const lastVideo = {
  video: { youtubeId: YOUTUBE_ID, startSeconds: 95 },
  date: new Date(new Date().getFullYear(), 11, 14, 10).toISOString(),
};

const other = { youtubeId: "9bZkp7q19f0", startSeconds: 0 };

describe("SongVideoField", () => {
  /** Shows the field and hands back what a save would send. */
  function renderField(startContext: VideoContext = {}) {
    const latest: { current?: VideoDraftState } = {};

    function Harness({ context }: { context: VideoContext }) {
      const state = useVideoDraft(context);

      latest.current = state;

      return <SongVideoField state={state} songTitle="Way Maker" lastVideo={lastVideo} />;
    }

    const { rerender } = render(<Harness context={startContext} />);

    return {
      getChange: () => latest.current?.videoChange,
      /** Refreshes the song while the field is open. */
      refresh: (context: VideoContext) => rerender(<Harness context={context} />),
    };
  }

  const paste = (text: string) =>
    fireEvent.paste(screen.getByLabelText("YouTube video"), {
      clipboardData: { getData: () => text },
    });

  it("should take the link and the start time out of a pasted message", () => {
    const { getChange } = renderField();

    paste(`Way Maker this week! https://youtu.be/${YOUTUBE_ID}?t=1234`);

    expect(getChange()).toMatchObject({
      scope: "song",
      video: { youtubeId: YOUTUBE_ID, startSeconds: 1234 },
    });
    expect(screen.getByLabelText("Minutes")).toHaveValue("20");
    expect(screen.getByLabelText("Seconds")).toHaveValue("34");
  });

  it("should take 20 typed in the minutes as 20 minutes", () => {
    const { getChange } = renderField({ songVideo: { youtubeId: YOUTUBE_ID, startSeconds: 0 } });

    fireEvent.change(screen.getByLabelText("Minutes"), { target: { value: "20" } });

    expect(getChange()).toMatchObject({
      scope: "setlist",
      video: { youtubeId: YOUTUBE_ID, startSeconds: 1200 },
    });
  });

  it("should say that other setlists keep the old start when only the start changes", () => {
    renderField({ songVideo: { youtubeId: YOUTUBE_ID, startSeconds: 95 } });

    fireEvent.change(screen.getByLabelText("Seconds"), { target: { value: "40" } });

    expect(screen.getByRole("status")).toHaveTextContent("Other setlists still start at 1:35.");
  });

  it("should leave the minutes as typed until the person moves on", () => {
    renderField({ songVideo: { youtubeId: YOUTUBE_ID, startSeconds: 0 } });

    const minutes = screen.getByLabelText("Minutes");

    fireEvent.change(minutes, { target: { value: "75" } });
    expect(minutes).toHaveValue("75");

    fireEvent.blur(minutes);
    expect(minutes).toHaveValue("15");
    expect(screen.getByLabelText("Hours")).toHaveValue("1");
  });

  it("should spread a pasted time over the boxes", () => {
    const { getChange } = renderField({ songVideo: { youtubeId: YOUTUBE_ID, startSeconds: 0 } });

    fireEvent.paste(screen.getByLabelText("Hours"), {
      clipboardData: { getData: () => "1:02:03" },
    });

    expect(getChange()).toMatchObject({
      scope: "setlist",
      video: { youtubeId: YOUTUBE_ID, startSeconds: 3723 },
    });
    expect(screen.getByLabelText("Minutes")).toHaveValue("2");
  });

  it("should say so and keep the text when what was pasted has no video in it", () => {
    const { getChange } = renderField();

    paste("https://vimeo.com/123");

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't find a YouTube video");
    expect(screen.getByLabelText("YouTube video")).toHaveValue("https://vimeo.com/123");
    expect(getChange()).toBeUndefined();
  });

  it("should offer the video from the last time the song was played", () => {
    const { getChange } = renderField();

    fireEvent.click(screen.getByRole("button", { name: /^Use the video (played|from) Dec 14/ }));

    expect(getChange()).toMatchObject({ scope: "song", video: lastVideo.video });
  });

  it("should not ask how far a song's first video reaches", () => {
    renderField();
    paste(`https://youtu.be/${YOUTUBE_ID}`);

    expect(
      screen.getByText("Shows every time you use this song."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Every time" })).not.toBeInTheDocument();
  });

  it("should keep another video to this setlist unless the person picks every time", () => {
    const { getChange } = renderField({ songVideo: other });

    expect(screen.queryByRole("button", { name: "Every time" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Change video" }));
    paste(`https://youtu.be/${YOUTUBE_ID}`);

    const video = { youtubeId: YOUTUBE_ID, startSeconds: 0 };

    expect(getChange()).toMatchObject({ scope: "setlist", video });
    expect(screen.getByRole("button", { name: "Only this setlist" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("status")).toHaveTextContent("Other setlists keep the video they have now.");

    fireEvent.click(screen.getByRole("button", { name: "Every time" }));
    expect(getChange()).toMatchObject({ scope: "song", video });
    expect(screen.getByRole("status")).toHaveTextContent("Past ones stay the same.");

    fireEvent.click(screen.getByRole("button", { name: "Undo change" }));
    expect(getChange()).toBeUndefined();
    expect(screen.getByText("Shows every time you use this song.")).toBeInTheDocument();
  });

  it("should offer a setlist's own video for every time, and the way back to the song's", () => {
    const own = { youtubeId: YOUTUBE_ID, startSeconds: 5 };
    const { getChange } = renderField({ songVideo: other, ownVideo: own });

    fireEvent.click(screen.getByRole("button", { name: "Every time" }));
    expect(getChange()).toMatchObject({ scope: "song", video: own });

    fireEvent.click(screen.getByRole("button", { name: "Only this setlist" }));
    expect(getChange()).toBeUndefined();

    fireEvent.click(screen.getByRole("button", { name: /^Use the song's video/ }));
    expect(getChange()).toMatchObject({ scope: "setlist", video: "song" });
    expect(screen.getByRole("status")).toHaveTextContent("Shows every time you use this song.");
  });

  it("should go back to the song's video from a setlist that has none", () => {
    const { getChange } = renderField({ songVideo: other, ownVideo: null });

    expect(screen.getByText("No video in this setlist.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Use the song's video/ }));
    expect(getChange()).toMatchObject({ scope: "setlist", video: "song" });
  });

  it("should put a removed video back", () => {
    const { getChange } = renderField({ songVideo: other });

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(getChange()).toMatchObject({ scope: "setlist", video: null });
    expect(screen.getByRole("group", { name: "Where to remove it" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Undo change" }));
    expect(getChange()).toBeUndefined();
    expect(screen.getByRole("button", { name: "Change video" })).toBeInTheDocument();
  });

  it("should never ask on the song's own page", () => {
    const { getChange } = renderField({ songVideo: other, isSongPage: true });

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(getChange()).toMatchObject({ scope: "song", video: null });
    expect(screen.queryByRole("button", { name: "Every time" })).not.toBeInTheDocument();
    expect(screen.getByText(/Past ones keep it/)).toBeInTheDocument();
  });

  it("should leave a setlist without a video when its own is removed", () => {
    const { getChange } = renderField({
      songVideo: other,
      ownVideo: { youtubeId: YOUTUBE_ID, startSeconds: 5 },
    });

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(getChange()).toMatchObject({ scope: "setlist", video: null });
    expect(screen.queryByRole("button", { name: "Every time" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Other setlists keep the video they have now.");
  });

  it("should say where a setlist's own video counts when the song has none", () => {
    const { getChange } = renderField({ ownVideo: { youtubeId: YOUTUBE_ID, startSeconds: 5 } });

    fireEvent.change(screen.getByLabelText("Seconds"), { target: { value: "9" } });
    expect(getChange()).toMatchObject({ scope: "setlist" });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Other setlists have no video for this song.",
    );
  });

  it("should ask which video to keep when someone else changed the song's meanwhile", () => {
    const mine = { youtubeId: YOUTUBE_ID, startSeconds: 9 };
    const { getChange, refresh } = renderField({ songVideo: { ...mine, startSeconds: 0 } });

    fireEvent.change(screen.getByLabelText("Seconds"), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Every time" }));
    refresh({ songVideo: other });

    expect(screen.getByText(/^Someone else just changed this song's video/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Seconds")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Use mine/ }));
    expect(getChange()).toMatchObject({ scope: "song", video: mine, replaces: other });
    expect(screen.getByLabelText("Seconds")).toHaveValue("9");
  });

  it("should ask which video to keep when someone else gave the setlist its own meanwhile", () => {
    const start = { youtubeId: YOUTUBE_ID, startSeconds: 0 };
    const mine = { ...start, startSeconds: 9 };
    const { getChange, refresh } = renderField({ songVideo: start });

    fireEvent.change(screen.getByLabelText("Seconds"), { target: { value: "9" } });
    refresh({ songVideo: start, ownVideo: other });

    expect(screen.getByText(/Pick the one to use in this setlist\.$/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Use mine/ }));
    expect(getChange()).toEqual({ scope: "setlist", video: mine, replacesHere: other });
  });

  it("should ask about the song and then the setlist when both changed meanwhile", () => {
    const start = { youtubeId: YOUTUBE_ID, startSeconds: 0 };
    const mine = { ...start, startSeconds: 9 };
    const own = { youtubeId: "kJQP7kiw5Fk", startSeconds: 0 };
    const { getChange, refresh } = renderField({ songVideo: start });

    fireEvent.change(screen.getByLabelText("Seconds"), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Every time" }));
    refresh({ songVideo: other, ownVideo: own });

    expect(screen.getByText(/Pick the one to use every time\.$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Use mine/ }));

    expect(screen.getByText(/Pick the one to use in this setlist\.$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Use mine/ }));

    expect(getChange()).toEqual({
      scope: "song",
      video: mine,
      replaces: other,
      replacesHere: own,
    });
  });

  it("must not bring back a typed time that was put back before someone else's change", () => {
    const start = { youtubeId: YOUTUBE_ID, startSeconds: 5 };
    const { getChange, refresh } = renderField({ songVideo: start });

    fireEvent.change(screen.getByLabelText("Seconds"), { target: { value: "6" } });
    fireEvent.change(screen.getByLabelText("Seconds"), { target: { value: "5" } });
    refresh({ songVideo: other });

    expect(getChange()).toBeUndefined();
    expect(screen.getByRole("button", { name: "Play from 0:00" })).toBeInTheDocument();
  });

  it("should drop the person's own change when they keep the other one", () => {
    const { getChange, refresh } = renderField({});

    paste(`https://youtu.be/${YOUTUBE_ID}`);
    refresh({ songVideo: other });
    fireEvent.click(screen.getByRole("button", { name: /^Use theirs/ }));

    expect(getChange()).toBeUndefined();
    expect(screen.getByRole("button", { name: "Play from 0:00" })).toBeInTheDocument();
  });

  it("should play from the start time on a tap", () => {
    renderField({ songVideo: { youtubeId: YOUTUBE_ID, startSeconds: 1234 } });

    fireEvent.click(screen.getByRole("button", { name: "Play from 20:34" }));
    expect(screen.getByTitle("Video of Way Maker")).toHaveAttribute(
      "src",
      expect.stringContaining("start=1234"),
    );
  });
});
