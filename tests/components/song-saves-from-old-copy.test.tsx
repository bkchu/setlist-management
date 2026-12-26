import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SongFileUploader } from "@/components/songs/song-file-uploader";
import { SongForm } from "@/components/songs/song-form";
import type { Song, SongFile } from "@/types";

const updateSong = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { organizationId: "org-1" } }) }));
vi.mock("@/lib/storage", () => ({ uploadSongFile: vi.fn().mockResolvedValue("uploads/new.png") }));
vi.mock("@/hooks/use-songs", () => ({ useSongs: () => ({ songs: [song], updateSong }) }));

function buildFile(path: string): SongFile {
  return { id: path, name: path, path, type: "image/png", size: 1, createdAt: "", updatedAt: "" };
}

const song: Song = {
  id: "song-1",
  title: "Amazng Grace",
  artist: "John Newton",
  notes: "",
  files: [],
  keyedFiles: { D: [buildFile("d.png")] },
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};
const upload = new File(["chart"], "new.png", { type: "image/png" });

/** Drops the fields left undefined, the way they are dropped on the way to the server. */
const sent = (mock: ReturnType<typeof vi.fn>, argument = 0) =>
  JSON.parse(JSON.stringify(mock.mock.calls[0][argument]));

describe("SongForm editing a song", () => {
  const onSubmit = vi.fn();

  const view = (current: Song) => (
    <SongForm open onOpenChange={vi.fn()} song={current} onSubmit={onSubmit} />
  );

  beforeEach(() => {
    onSubmit.mockReset().mockResolvedValue(undefined);
  });

  it("should send only the title when only the title was edited", async () => {
    render(view(song));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Amazing Grace" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(sent(onSubmit)).toEqual({ title: "Amazing Grace" });
  });

  it("should send only the new chart, with the text typed so far", async () => {
    render(view(song));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Amazing Grace" } });
    fireEvent.change(document.querySelector("#files") as HTMLInputElement, {
      target: { files: [upload] },
    });

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(sent(onSubmit)).toEqual({
      title: "Amazing Grace",
      addFiles: [
        { musicalKey: "D", file: expect.objectContaining({ name: "new.png", path: "uploads/new.png" }) },
      ],
    });
  });

  it("should name only the removed chart, and keep showing it when the save fails", async () => {
    onSubmit.mockRejectedValue(new Error("offline"));
    render(view(song));
    fireEvent.click(screen.getByRole("button", { name: "Remove d.png" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(sent(onSubmit)).toEqual({ removeFilePaths: ["d.png"] });
    expect(screen.getByText("d.png")).toBeInTheDocument();
  });

  it("should keep the typed title when the song refreshes", () => {
    const { rerender } = render(view(song));

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Amazing Grace" } });
    rerender(view({ ...song, notes: "Changed elsewhere", updatedAt: "later" }));

    expect(screen.getByLabelText("Title")).toHaveValue("Amazing Grace");
  });
});

describe("SongFileUploader", () => {
  it("should send only the uploaded chart", async () => {
    updateSong.mockResolvedValue(song);

    const { container } = render(
      <SongFileUploader songId="song-1" songKey="E" onUploadComplete={vi.fn()} />,
    );

    fireEvent.change(container.querySelector("input") as HTMLInputElement, {
      target: { files: [upload] },
    });

    await waitFor(() => expect(updateSong).toHaveBeenCalled());
    expect(sent(updateSong, 1)).toEqual({
      addFiles: [{ musicalKey: "E", file: expect.objectContaining({ path: "uploads/new.png" }) }],
    });
  });
});
