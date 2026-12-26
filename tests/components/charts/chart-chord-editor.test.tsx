import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChartChordEditor } from "@/components/charts/chords/chart-chord-editor";
import type { SongFile } from "@/types";
import type { ChartChord, ChartReading } from "@/types/chart-reading";

const editChords = vi.hoisted(() => vi.fn());
const listReadings = vi.hoisted(() => vi.fn());
const setKey = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());

vi.mock("@/server/functions/chart-readings", () => ({
  editChartChordsFn: editChords,
  listChartReadingsFn: listReadings,
  setChartKeyFn: setKey,
}));
vi.mock("react-pdf", () => ({ Document: () => null, Page: () => null }));
vi.mock("@/lib/pdf-worker", () => ({}));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

const FILE_ID = "6982f653-c11f-4f58-a9fc-3cca9a523e7d";

function buildChord(id: string, chord: string, left: number, isSure: boolean): ChartChord {
  return {
    id,
    chord,
    box: [left, 100, left + 30, 120],
    erase: [],
    isSure,
    paper: "#ffffff",
    ink: "#000000",
  };
}

const reading: ChartReading = {
  songFileId: FILE_ID,
  status: "review",
  key: "D",
  unsureCount: 2,
  needsKeyCheck: false,
  pages: [
    {
      page: 1,
      chords: [
        buildChord("sure", "G", 100, true),
        buildChord("first", "D/F#", 300, false),
        buildChord("second", "Bm7", 500, false),
      ],
    },
  ],
};

const file: SongFile = {
  id: FILE_ID,
  name: "chart.png",
  path: "org/chart.png",
  type: "image/png",
  size: 1,
  createdAt: "",
  updatedAt: "",
  musicalKey: "G",
  reading,
};

async function openEditor(shown: SongFile = file) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChartChordEditor file={shown} url="https://example.test/chart.png" onClose={vi.fn()} />
    </QueryClientProvider>,
  );

  const page = await screen.findByRole("group", { name: "Chords on this page" });

  // The page is drawn 500 pixels wide, so a page unit is half a pixel.
  page.getBoundingClientRect = () => new DOMRect(0, 0, 500, 700);

  return page;
}

describe("ChartChordEditor", () => {
  beforeEach(() => {
    editChords.mockReset().mockResolvedValue(undefined);
    setKey.mockReset().mockResolvedValue(undefined);
    listReadings.mockReset().mockResolvedValue([reading]);
    toastError.mockReset();
  });

  it("should go through the unsure chords one after the other", async () => {
    await openEditor();
    fireEvent.click(screen.getByRole("button", { name: "Check one by one" }));

    expect(screen.getByLabelText("Chord")).toHaveValue("D/F#");
    fireEvent.click(screen.getByRole("button", { name: "Looks right" }));

    expect(await screen.findByDisplayValue("Bm7")).toBeInTheDocument();
    await waitFor(() =>
      expect(editChords).toHaveBeenCalledWith({
        data: { songFileId: FILE_ID, edits: [{ type: "confirm", id: "first" }] },
      }),
    );
  });

  it("should pick the chord nearest to a tap, and save its new name", async () => {
    const page = await openEditor();

    fireEvent.click(page, { clientX: 70, clientY: 65 });
    fireEvent.change(screen.getByLabelText("Chord"), { target: { value: "Gsus4" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(editChords).toHaveBeenCalledWith({
        data: { songFileId: FILE_ID, edits: [{ type: "rename", id: "sure", chord: "Gsus4" }] },
      }),
    );
  });

  it("should select nothing when a tap is far from every chord", async () => {
    const page = await openEditor();

    fireEvent.click(page, { clientX: 250, clientY: 600 });

    expect(screen.queryByLabelText("Chord")).not.toBeInTheDocument();
  });

  it("should refuse a name that is not a chord", async () => {
    await openEditor();
    fireEvent.click(screen.getByRole("button", { name: "Check one by one" }));
    fireEvent.change(screen.getByLabelText("Chord"), { target: { value: "Hello" } });

    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByText(/write a chord such as/i)).toBeInTheDocument();
  });

  it("should place a missed chord where the chart is tapped", async () => {
    const page = await openEditor();

    fireEvent.click(screen.getByRole("button", { name: "Add a chord" }));
    fireEvent.click(page, { clientX: 100, clientY: 200 });
    fireEvent.change(screen.getByLabelText("Chord"), { target: { value: "Em" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() =>
      expect(editChords).toHaveBeenCalledWith({
        data: {
          songFileId: FILE_ID,
          edits: [{ type: "add", page: 1, chord: "Em", box: [190, 390, 210, 410] }],
        },
      }),
    );
  });

  it("should accept every unsure chord at once, and say so when that fails", async () => {
    editChords.mockRejectedValue(new Error("offline"));
    await openEditor();
    fireEvent.click(screen.getByRole("button", { name: "All look right" }));

    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(editChords).toHaveBeenCalledWith({
      data: {
        songFileId: FILE_ID,
        edits: [
          { type: "confirm", id: "first" },
          { type: "confirm", id: "second" },
        ],
      },
    });
  });

  it("should ask which key is right when the chart's name and chords disagree", async () => {
    await openEditor({ ...file, reading: { ...reading, needsKeyCheck: true } });

    const question = screen.getByText(/filed under G, but the chords on the page look like D/i)
      .parentElement as HTMLElement;

    fireEvent.click(within(question).getByRole("button", { name: "D" }));

    await waitFor(() =>
      expect(setKey).toHaveBeenCalledWith({ data: { songFileId: FILE_ID, musicalKey: "D" } }),
    );
  });
});
