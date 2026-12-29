import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { SongVideoField } from "@/components/setlists/song-video-field";
import type { SongVideo } from "@/types";

const YOUTUBE_ID = "dQw4w9WgXcQ";
const lastVideo = {
  video: { youtubeId: YOUTUBE_ID, startSeconds: 95 },
  date: new Date(new Date().getFullYear(), 11, 14, 10).toISOString(),
};

describe("SongVideoField", () => {
  function renderField(startVideo?: SongVideo) {
    const onChange = vi.fn();

    function Harness() {
      const [video, setVideo] = useState(startVideo);

      return (
        <SongVideoField
          video={video}
          songTitle="Way Maker"
          lastVideo={lastVideo}
          onChange={(next) => {
            onChange(next);
            setVideo(next);
          }}
        />
      );
    }

    render(<Harness />);

    return { onChange };
  }

  const paste = (text: string) =>
    fireEvent.paste(screen.getByLabelText("YouTube link"), {
      clipboardData: { getData: () => text },
    });

  it("should take the link and the start time out of a pasted message", () => {
    const { onChange } = renderField();

    paste(`Way Maker this week! https://youtu.be/${YOUTUBE_ID}?t=1234`);

    expect(onChange).toHaveBeenLastCalledWith({ youtubeId: YOUTUBE_ID, startSeconds: 1234 });
    expect(screen.getByLabelText("Song starts at")).toHaveValue("20:34");
  });

  it("should put the colon in while the start time is typed", () => {
    const { onChange } = renderField({ youtubeId: YOUTUBE_ID, startSeconds: 0 });

    fireEvent.change(screen.getByLabelText("Song starts at"), { target: { value: "2034" } });

    expect(screen.getByLabelText("Song starts at")).toHaveValue("20:34");
    expect(onChange).toHaveBeenLastCalledWith({ youtubeId: YOUTUBE_ID, startSeconds: 1234 });
  });

  it("should say so and keep the text when what was pasted has no video in it", () => {
    const { onChange } = renderField();

    paste("https://vimeo.com/123");

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't find a YouTube video");
    expect(screen.getByLabelText("YouTube link")).toHaveValue("https://vimeo.com/123");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("should offer the video from the last time the song was played", () => {
    const { onChange } = renderField();

    fireEvent.click(screen.getByRole("button", { name: "Use the link from Dec 14" }));

    expect(onChange).toHaveBeenLastCalledWith(lastVideo.video);
    expect(screen.queryByRole("button", { name: /use the link/i })).not.toBeInTheDocument();
  });

  it("should play from the start time on a tap, and go back to an empty field on Remove", () => {
    const { onChange } = renderField({ youtubeId: YOUTUBE_ID, startSeconds: 1234 });

    fireEvent.click(screen.getByRole("button", { name: "Play from 20:34" }));
    expect(screen.getByTitle("Video of Way Maker")).toHaveAttribute(
      "src",
      expect.stringContaining("start=1234"),
    );

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(onChange).toHaveBeenLastCalledWith(undefined);
    expect(screen.getByLabelText("YouTube link")).toHaveValue("");
  });
});
