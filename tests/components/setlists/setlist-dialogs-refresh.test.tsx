import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EditSongDialog } from "@/components/setlists/EditSongDialog";
import { SetlistForm } from "@/components/setlists/setlist-form";
import type { Setlist, SetlistSong, Song, SongFile, SongVideo } from "@/types";

vi.mock("react-pdf", () => ({
  Document: () => null,
  Page: () => null,
  pdfjs: { GlobalWorkerOptions: {} },
}));
vi.mock("@/lib/pdf-worker", () => ({}));
vi.mock("@/components/songs/song-file-uploader", () => ({ SongFileUploader: () => null }));
const songList = vi.hoisted(() => ({ current: [] as Song[] }));
vi.mock("@/hooks/use-songs", () => ({ useSongs: () => ({ songs: songList.current }) }));

beforeEach(() => {
  songList.current = [];
});

const setlistSong: SetlistSong = {
  id: "entry-1",
  songId: "song-1",
  order: 1,
  key: "D",
  notes: "Open quietly",
  title: "First Song",
  artist: "",
  song: { id: "song-1", title: "First Song", artist: "" },
};

const setlist: Setlist = {
  id: "setlist-1",
  name: "Sunday",
  date: "2026-03-01T10:00:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  songs: [setlistSong],
};

describe("EditSongDialog", () => {
  function renderDialog(onSave: () => Promise<void>) {
    const onOpenChange = vi.fn();

    render(
      <QueryClientProvider client={new QueryClient()}>
        <EditSongDialog editingSong={setlistSong} onOpenChange={onOpenChange} onSave={onSave} />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByLabelText("Notes"), {
      target: { value: "Skip the bridge" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    return { onOpenChange };
  }

  it("should save only the notes when only the notes were edited", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const { onOpenChange } = renderDialog(onSave);

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onSave).toHaveBeenCalledWith("entry-1", { notes: "Skip the bridge" });
  });

  it("should stay open with the typed notes when the save is refused", async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("refused"));
    const { onOpenChange } = renderDialog(onSave);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled(),
    );
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Notes")).toHaveValue("Skip the bridge");
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't save the song. Try again.");
  });

  it("should say that a new key is for everyone and that nobody gets a message, before it is saved", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);

    render(
      <QueryClientProvider client={new QueryClient()}>
        <EditSongDialog
          editingSong={setlistSong}
          part="key"
          lastPlayed="Last played Nov 21, in C."
          onOpenChange={vi.fn()}
          onSave={onSave}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByRole("dialog", { name: "Change key for everyone" })).toBeInTheDocument();
    expect(screen.getByText("Last played Nov 21, in C.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change key" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "E" }));
    expect(screen.getByText("The app won't message the team, so let them know.")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Change to E" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith("entry-1", { key: "E" }));
  });

  it("should ask before it moves the team to the key of a chart that can't change", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const sheetMusic: SongFile = {
      id: "chart",
      name: "chart.png",
      path: "chart.png",
      type: "image/png",
      size: 1,
      createdAt: "",
      updatedAt: "",
      reading: { status: "sheet_music", key: "G", unsureCount: 0, misprintCount: 0 },
    };

    render(
      <QueryClientProvider client={new QueryClient()}>
        <EditSongDialog
          editingSong={{ ...setlistSong, song: { ...setlistSong.song, keyedFiles: { G: [sheetMusic] } } }}
          part="chart"
          onOpenChange={vi.fn()}
          onSave={onSave}
        />
      </QueryClientProvider>,
    );

    expect(
      screen.getByText("This chart is in G. The app can't change printed notes to D."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add a chart in D" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Change team's key to G" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Change key for everyone" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Change to G" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith("entry-1", { key: "G" }));
  });

  describe("with a video", () => {
    const songVideo = { youtubeId: "9bZkp7q19f0", startSeconds: 5 };
    const pasted = { youtubeId: "dQw4w9WgXcQ", startSeconds: 1234 };

    /** Opens the dialog for the song, with or without a video of its own. */
    function openDialog(video: SongVideo | undefined, onSave: () => Promise<void>) {
      render(
        <QueryClientProvider client={new QueryClient()}>
          <EditSongDialog
            editingSong={{ ...setlistSong, video, song: { ...setlistSong.song, video } }}
            onOpenChange={vi.fn()}
            onSave={onSave}
          />
        </QueryClientProvider>,
      );
    }

    const paste = () =>
      fireEvent.change(screen.getByLabelText("YouTube video"), {
        target: { value: "https://youtu.be/dQw4w9WgXcQ?t=1234" },
      });
    const save = () => fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    it("should save a song's first video for every time", async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      openDialog(undefined, onSave);
      paste();
      save();

      await waitFor(() =>
        expect(onSave).toHaveBeenCalledWith("entry-1", {
          videoChange: { scope: "song", video: pasted, replaces: null, replacesHere: "song" },
        }),
      );
    });

    it("should name the replaced video when another one is saved for every time", async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      openDialog(songVideo, onSave);
      fireEvent.click(screen.getByRole("button", { name: "Change video" }));
      paste();
      fireEvent.click(screen.getByRole("button", { name: "Every time" }));
      save();

      await waitFor(() =>
        expect(onSave).toHaveBeenCalledWith("entry-1", {
          videoChange: { scope: "song", video: pasted, replaces: songVideo, replacesHere: "song" },
        }),
      );
    });

    it("should save that the video is gone from this setlist", async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);

      openDialog(songVideo, onSave);
      fireEvent.click(screen.getByRole("button", { name: "Remove" }));
      save();

      await waitFor(() =>
        expect(onSave).toHaveBeenCalledWith("entry-1", {
          videoChange: { scope: "setlist", video: null, replacesHere: "song" },
        }),
      );
    });

    it("should replace the newer video only after the person picks their own", async () => {
      const onSave = vi.fn().mockRejectedValue(new Error("refused"));

      openDialog(undefined, onSave);
      paste();
      save();
      await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled());

      songList.current = [{ ...setlistSong.song, video: songVideo } as Song];
      fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Loud" } });
      expect(screen.getByRole("alert")).toHaveTextContent("Pick a video above, then save.");
      expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();

      fireEvent.click(screen.getByRole("button", { name: /^Use mine/ }));
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      save();

      await waitFor(() =>
        expect(onSave).toHaveBeenLastCalledWith(
          "entry-1",
          expect.objectContaining({
            videoChange: { scope: "song", video: pasted, replaces: songVideo, replacesHere: "song" },
          }),
        ),
      );
    });
  });
});

describe("SetlistForm", () => {
  it("should keep the typed name when the setlist refreshes, and send only the name", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const view = (current: Setlist) => (
      <SetlistForm open onOpenChange={vi.fn()} setlist={current} onSubmit={onSubmit} />
    );
    const { rerender } = render(view(setlist));
    const nameField = screen.getByDisplayValue("Sunday");

    fireEvent.change(nameField, { target: { value: "Easter" } });
    rerender(view({ ...setlist, date: "2026-03-08T10:00:00.000Z", updatedAt: "later" }));
    expect(nameField).toHaveValue("Easter");

    fireEvent.submit(nameField.closest("form") as HTMLFormElement);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ name: "Easter", date: undefined }));
  });
});
