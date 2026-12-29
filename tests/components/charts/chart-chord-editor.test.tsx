import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChartChordEditor } from "@/components/charts/chords/chart-chord-editor";
import { transposeChord } from "@/lib/chords/chord";
import type { SongFile } from "@/types";
import type { ChartChord, ChartReading } from "@/types/chart-reading";

const editChords = vi.hoisted(() => vi.fn());
const listReadings = vi.hoisted(() => vi.fn());
const onClose = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());
const dismissToasts = vi.hoisted(() => vi.fn());

vi.mock("@/server/functions/chart-readings", () => ({
  editChartChordsFn: editChords,
  listChartReadingsFn: listReadings,
  setChartKeyFn: vi.fn(),
}));
vi.mock("react-pdf", () => ({ Document: () => null, Page: () => null }));
vi.mock("@/lib/pdf-worker", () => ({}));
vi.mock("sonner", () => ({ toast: { dismiss: dismissToasts, error: toastError } }));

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
  misprintCount: 0,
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

async function openEditor(shown: ChartReading = reading) {
  listReadings.mockResolvedValue([shown]);

  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChartChordEditor file={file} url="https://example.test/chart.png" onClose={onClose} />
    </QueryClientProvider>,
  );

  const page = await screen.findByRole("group", { name: "Chords on this chart" });

  // The page is drawn 500 pixels wide, so a page unit is half a pixel.
  page.getBoundingClientRect = () => new DOMRect(0, 0, 500, 700);

  return page;
}

describe("ChartChordEditor", () => {
  beforeEach(() => {
    editChords.mockReset().mockResolvedValue(undefined);
    onClose.mockReset();
    listReadings.mockReset().mockResolvedValue([reading]);
    toastError.mockReset();
    dismissToasts.mockReset();
  });

  it("should put away messages from the page behind, which would lie over the question", async () => {
    await openEditor();

    expect(dismissToasts).toHaveBeenCalledOnce();
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription(/The whole team sees these changes\./);
  });

  it("should ask about each unsure chord, then say it is saved and stay open to undo", async () => {
    const [page] = reading.pages;

    await openEditor();
    // The server has the first answer by the time the page asks again.
    listReadings.mockResolvedValue([
      {
        ...reading,
        pages: [
          {
            ...page,
            chords: page.chords.map((chord) => (chord.id === "first" ? { ...chord, isSure: true } : chord)),
          },
        ],
      },
    ]);

    fireEvent.click(await screen.findByRole("button", { name: "Yes, D/F#" }));
    await waitFor(() =>
      expect(editChords).toHaveBeenCalledWith({
        data: { songFileId: FILE_ID, edits: [{ type: "confirm", id: "first" }] },
      }),
    );
    expect(onClose).not.toHaveBeenCalled();

    listReadings.mockResolvedValue([
      { ...reading, pages: [{ ...page, chords: page.chords.map((chord) => ({ ...chord, isSure: true })) }] },
    ]);
    fireEvent.click(await screen.findByRole("button", { name: "Yes, Bm7" }));

    expect(await screen.findByText("Saved.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(editChords).toHaveBeenCalledTimes(2));
    listReadings.mockResolvedValue([
      {
        ...reading,
        pages: [
          { ...page, chords: page.chords.map((chord) => (chord.id === "first" ? { ...chord, isSure: true } : chord)) },
        ],
      },
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() =>
      expect(editChords).toHaveBeenLastCalledWith({
        data: {
          songFileId: FILE_ID,
          edits: [{ type: "restore", page: 1, chord: page.chords[2], left: { chord: "Bm7", isSure: true } }],
        },
      }),
    );
    expect(await screen.findByRole("button", { name: "Yes, Bm7" })).toBeInTheDocument();
  });

  it("should not call an answer saved before it is, and say so without a connection", async () => {
    const [page] = reading.pages;
    let finishSaving!: () => void;

    editChords.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishSaving = resolve;
      }),
    );
    await openEditor({ ...reading, pages: [{ ...page, chords: page.chords.slice(0, 2) }] });
    fireEvent.click(await screen.findByRole("button", { name: "Yes, D/F#" }));

    expect(await screen.findByText("Saving.")).toBeInTheDocument();
    act(() => onlineManager.setOnline(false));
    expect(screen.getByText(/you're offline, so this isn't saved yet/i)).toBeInTheDocument();
    act(() => onlineManager.setOnline(true));

    listReadings.mockResolvedValue([
      { ...reading, pages: [{ ...page, chords: [page.chords[0], { ...page.chords[1], isSure: true }] }] },
    ]);
    finishSaving();
    expect(await screen.findByText("Saved.")).toBeInTheDocument();
  });

  it("should ask once for all unsure chords that were read the same", async () => {
    const [page] = reading.pages;

    await openEditor({
      ...reading,
      pages: [{ ...page, chords: page.chords.map((chord) => ({ ...chord, chord: "G", isSure: false })) }],
    });
    fireEvent.click(await screen.findByRole("button", { name: "Yes, all G" }));

    await waitFor(() =>
      expect(editChords).toHaveBeenCalledWith({
        data: {
          songFileId: FILE_ID,
          edits: ["sure", "first", "second"].map((id) => ({ type: "confirm", id })),
        },
      }),
    );
  });

  it.each([
    ["the key they were left in", ["C/E", "Am7"], "The rest of the chart is in D. These 2 are still in C."],
    ["no key when they come from different ones", ["C/E", "Gm7"], "The rest of the chart is in D. These 2 are still in another key."],
  ])("should ask once about chords left over, naming %s", async (_name, printed, text) => {
    const [page] = reading.pages;
    const [sure, ...unsure] = page.chords;
    const leftOver = unsure.map((chord, index) => ({ ...chord, printed: printed[index] }));

    await openEditor({ ...reading, pages: [{ ...page, chords: [sure, ...leftOver] }] });

    expect(await screen.findByText("These 2 chords look wrong")).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fix all 2" }));

    await waitFor(() =>
      expect(editChords).toHaveBeenCalledWith({
        data: {
          songFileId: FILE_ID,
          edits: [
            { type: "confirm", id: "first" },
            { type: "confirm", id: "second" },
          ],
        },
      }),
    );
  });

  it("should ask a skipped question again when someone goes back", async () => {
    await openEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Skip" }));
    expect(screen.getByText("Is this Bm7?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to the last answer" }));

    expect(screen.getByText("Is this D/F#?")).toBeInTheDocument();
  });

  it("should put chords with different names back as they were, never under one name", async () => {
    const [page] = reading.pages;
    const leftOver = page.chords.map((chord) => (chord.isSure ? chord : { ...chord, printed: "C" }));

    await openEditor({ ...reading, pages: [{ ...page, chords: leftOver }] });
    listReadings.mockResolvedValue([
      { ...reading, pages: [{ ...page, chords: leftOver.map((chord) => ({ ...chord, isSure: true })) }] },
    ]);
    fireEvent.click(await screen.findByRole("button", { name: "Fix all 2" }));
    fireEvent.click(await screen.findByRole("button", { name: "Undo all 2" }));

    await waitFor(() =>
      expect(editChords).toHaveBeenLastCalledWith({
        data: {
          songFileId: FILE_ID,
          edits: [leftOver[1], leftOver[2]].map((chord) => ({
            type: "restore",
            page: 1,
            chord,
            left: { chord: chord.chord, isSure: true },
          })),
        },
      }),
    );
  });

  it("should keep every chord as printed with one tap", async () => {
    const [page] = reading.pages;
    const leftOver = page.chords.map((chord, index) =>
      chord.isSure ? chord : { ...chord, printed: ["", "C", "Am"][index] },
    );

    await openEditor({ ...reading, pages: [{ ...page, chords: leftOver }] });
    fireEvent.click(await screen.findByRole("button", { name: "Leave them as they are" }));

    await waitFor(() =>
      expect(editChords).toHaveBeenCalledWith({
        data: {
          songFileId: FILE_ID,
          edits: [
            { type: "rename", id: "first", chord: "C" },
            { type: "rename", id: "second", chord: "Am" },
          ],
        },
      }),
    );
  });

  it("should list each change once, with how many chords it covers, and the rest on request", async () => {
    const [page] = reading.pages;
    const names = ["E", "E", "B", "A", "F#m", "C#m", "G#m", "B/D#"];
    const chords = names.map((name, index) => ({
      ...buildChord(`left-${index}`, name, 100 * index, false),
      printed: transposeChord(name, { from: "E", to: "D" }),
    }));

    await openEditor({ ...reading, pages: [{ ...page, chords }] });

    expect((await screen.findByText("E", { selector: "span" })).textContent).toBe("D → E ×2");
    expect(screen.queryByText("B/D#", { selector: "span" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "2 more" }));
    expect(screen.getByText("B/D#", { selector: "span" }).textContent).toBe("A/C# → B/D#");
  });

  it("should keep a name that is being typed when another chord is tapped", async () => {
    const page = await openEditor();

    fireEvent.click(await screen.findByRole("button", { name: "No" }));
    fireEvent.change(screen.getByLabelText("Chord"), { target: { value: "Gsus" } });
    fireEvent.click(page, { clientX: 257, clientY: 55 });

    expect(screen.getByLabelText("Chord")).toHaveValue("Gsus");
  });

  it("should keep a name that is being typed when empty paper is tapped", async () => {
    const page = await openEditor();

    fireEvent.click(await screen.findByRole("button", { name: "No" }));
    fireEvent.change(screen.getByLabelText("Chord"), { target: { value: "Gsus" } });
    fireEvent.click(page, { clientX: 250, clientY: 600 });

    expect(screen.getByLabelText("Chord")).toHaveValue("Gsus");
  });

  it("should offer the chart's other chords when one was misread", async () => {
    await openEditor();
    fireEvent.click(await screen.findByRole("button", { name: "No" }));
    fireEvent.click(screen.getAllByRole("button", { name: "G" }).at(-1) as HTMLElement);

    await waitFor(() =>
      expect(editChords).toHaveBeenCalledWith({
        data: { songFileId: FILE_ID, edits: [{ type: "rename", id: "first", chord: "G" }] },
      }),
    );
  });

  it("should leave settled chords alone until someone wants to change one, with one way out", async () => {
    const [page] = reading.pages;
    const picker = await openEditor({ ...reading, pages: [{ ...page, chords: page.chords.slice(0, 2) }] });

    listReadings.mockResolvedValue([
      { ...reading, pages: [{ ...page, chords: page.chords.slice(0, 2).map((chord) => ({ ...chord, isSure: true })) }] },
    ]);
    fireEvent.click(await screen.findByRole("button", { name: "Yes, D/F#" }));
    await screen.findByText("Saved.");
    expect(screen.getByRole("button", { name: "Close" })).toHaveClass("hidden");

    fireEvent.click(picker, { clientX: 57, clientY: 55 });
    expect(screen.queryByLabelText("Chord")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Change a chord" }));
    expect(screen.getByText("Saved. Tap a chord to change it.")).toBeInTheDocument();
    fireEvent.click(picker, { clientX: 57, clientY: 55 });
    expect(screen.getByLabelText("Chord")).toBeInTheDocument();
  });

  it("should pick the chord nearest to a tap, and save its new name", async () => {
    const [settled] = reading.pages;
    const page = await openEditor({
      ...reading,
      pages: [{ ...settled, chords: settled.chords.map((chord) => ({ ...chord, isSure: true })) }],
    });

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
    fireEvent.click(await screen.findByRole("button", { name: "No" }));
    fireEvent.change(screen.getByLabelText("Chord"), { target: { value: "Hello" } });

    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByText(/type a chord such as/i)).toBeInTheDocument();
  });

  it("should place a missed chord where the chart is tapped", async () => {
    const [{ chords }] = reading.pages;
    const page = await openEditor({ ...reading, pages: [{ page: 1, chords: [chords[0]] }] });

    fireEvent.click(screen.getByRole("button", { name: "Add a chord" }));
    fireEvent.click(page, { clientX: 100, clientY: 200 });
    expect(screen.getByTestId("placed-chord")).toBeInTheDocument();
    // A second tap while the name is typed must not move the chord.
    fireEvent.click(page, { clientX: 300, clientY: 400 });
    fireEvent.change(screen.getByLabelText("Chord"), { target: { value: "Em" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(editChords).toHaveBeenCalledWith({
        data: {
          songFileId: FILE_ID,
          edits: [{ type: "add", page: 1, chord: "Em", box: [190, 390, 210, 410] }],
        },
      }),
    );
  });

  it("should ask again when an answer could not be saved, and never call it saved", async () => {
    const [page] = reading.pages;

    editChords.mockRejectedValue(new Error("offline"));
    await openEditor({ ...reading, pages: [{ ...page, chords: page.chords.slice(0, 2) }] });
    // Without news from the server, only the app itself can put the question back.
    listReadings.mockReturnValue(new Promise(() => undefined));
    fireEvent.click(await screen.findByRole("button", { name: "Yes, D/F#" }));

    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(await screen.findByRole("button", { name: "Yes, D/F#" })).toBeInTheDocument();
    expect(screen.queryByText("Saved.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back to the last answer" })).not.toBeInTheDocument();
  });
});
