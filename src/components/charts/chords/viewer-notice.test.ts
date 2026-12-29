import { describe, expect, it } from "vitest";
import type { SlideItem } from "@/types";
import {
  getKeyOnScreen,
  getViewerNotice,
  hasDrawnChords,
  isChangingKey,
} from "./viewer-notice";

function makeSlide(changes: Partial<SlideItem> = {}): SlideItem {
  return {
    key: "chart.png",
    type: "image",
    id: "chart",
    name: "chart.png",
    url: "",
    path: "",
    size: 1,
    created_at: "",
    song_id: "song",
    keyInfo: "E",
    musicalKey: "D",
    shift: { from: "D", to: "E" },
    chordPages: [],
    reading: { status: "ready", key: "D", unsureCount: 0, misprintCount: 0 },
    ...changes,
  };
}

const waiting = { shift: undefined, chordPages: undefined, isWrongKey: true };

describe("getKeyOnScreen", () => {
  it("should name the key a musician reads, not the one that was asked for", () => {
    expect(getKeyOnScreen(makeSlide(), false)).toBe("E");
    expect(getKeyOnScreen(makeSlide(), true)).toBe("D");
    expect(getKeyOnScreen(makeSlide(waiting), false)).toBe("D");
    expect(getKeyOnScreen(makeSlide({ ...waiting, musicalKey: undefined }), false)).toBe("");
  });
});

describe("hasDrawnChords", () => {
  it("should correct a page in its own key, but never one whose key is in doubt", () => {
    const leftOver = {
      id: "a",
      chord: "A",
      printed: "G",
      box: [0, 0, 1, 1] as [number, number, number, number],
      erase: [],
      isSure: false,
      paper: "#ffffff",
      ink: "#000000",
    };
    const own = makeSlide({ shift: undefined, chordPages: [{ page: 1, chords: [leftOver] }] });
    const reading = { ...own.reading!, status: "review" as const, key: "Ab" };

    expect(hasDrawnChords(own)).toBe(true);
    expect(hasDrawnChords({ ...own, reading })).toBe(false);
  });

  it("should leave the page alone when someone kept a chord as printed", () => {
    const kept = {
      id: "a",
      chord: "G",
      printed: "G",
      isEdited: true,
      box: [0, 0, 1, 1] as [number, number, number, number],
      erase: [],
      isSure: true,
      paper: "#ffffff",
      ink: "#000000",
    };

    expect(
      hasDrawnChords(makeSlide({ shift: undefined, chordPages: [{ page: 1, chords: [kept] }] })),
    ).toBe(false);
  });
});

describe("isChangingKey", () => {
  it("should be true only while the asked key is still on its way", () => {
    expect(isChangingKey(makeSlide({ ...waiting, isReadingChords: true }))).toBe(true);
    expect(isChangingKey(makeSlide({ isReadingChords: true }))).toBe(false);
  });
});

describe("getViewerNotice", () => {
  it("should say nothing when the chart is in the asked key", () => {
    expect(getViewerNotice({ slide: makeSlide(), isOriginalShown: false })).toBeUndefined();
  });

  it("should say which key the page is in while it is shown as uploaded", () => {
    expect(
      getViewerNotice({ slide: makeSlide(), teamKey: "E", isOriginalShown: true })?.notice,
    ).toEqual({
      text: "This is the original chart, in D.",
      actions: [{ type: "hide-original", label: "Show in E" }],
    });
  });

  it("should offer back the own key that a new team key dropped", () => {
    const { notice } =
      getViewerNotice({
        slide: makeSlide(),
        teamKey: "E",
        isOriginalShown: false,
        change: { text: "Team's key changed from G to E", droppedKey: "C" },
      }) ?? {};

    expect(notice?.text).toBe("Team's key changed from G to E.");
    expect(notice?.actions).toEqual([
      { type: "keep-own-key", label: "Keep C shapes, capo 4", key: "C" },
      { type: "keep-team-key", label: "No capo" },
    ]);
  });

  it("should leave room for the own key beside chords to check", () => {
    const reading = { ...makeSlide().reading!, status: "review" as const, unsureCount: 2 };
    const { notice } =
      getViewerNotice({
        slide: makeSlide({ reading }),
        teamKey: "E",
        isOriginalShown: false,
        change: { text: "Team's key changed from G to E", droppedKey: "C" },
      }) ?? {};

    expect(notice?.actions.map(({ label }) => label)).toEqual(["Check chords", "Keep C shapes, capo 4"]);
  });

  it("should offer the key this person last played the song in, with today's capo", () => {
    const input = { slide: makeSlide(), teamKey: "E", isOriginalShown: false };

    expect(getViewerNotice({ ...input, lastOwnKey: "C" })?.notice).toEqual({
      text: "You've played this with C shapes before.",
      actions: [
        { type: "keep-own-key", label: "Play C shapes, capo 4", key: "C" },
        { type: "keep-team-key", label: "No capo" },
      ],
    });
    expect(getViewerNotice({ ...input, lastOwnKey: "E" })).toBeUndefined();
    // No capo gets from F down to E.
    expect(getViewerNotice({ ...input, lastOwnKey: "F" })).toBeUndefined();
    expect(
      getViewerNotice({ ...input, slide: makeSlide({ keyInfo: "C" }), lastOwnKey: "C" }),
    ).toBeUndefined();
  });

  it("should offer the last key beside the chords to check, but not over a question about the page", () => {
    const reading = {
      status: "review" as const,
      key: "D",
      unsureCount: 2,
      misprintCount: 0,
    };
    const input = { teamKey: "E", isOriginalShown: false, lastOwnKey: "C" };

    expect(
      getViewerNotice({ ...input, slide: makeSlide({ reading }) })?.notice.actions,
    ).toEqual([
      { type: "check", label: "Check chords" },
      { type: "keep-own-key", label: "Play C shapes, capo 4", key: "C" },
    ]);
    expect(
      getViewerNotice({
        ...input,
        slide: makeSlide({ reading: { ...reading, key: "G" } }),
      })?.notice.actions.map(({ type }) => type),
    ).toEqual(["set-key", "set-key"]);
  });

  it("should point at the other page when that one holds the song back", () => {
    const other = {
      id: "other",
      name: "other.png",
      path: "",
      type: "",
      size: 1,
      createdAt: "",
      updatedAt: "",
      musicalKey: "D",
      reading: { status: "review" as const, key: "G", unsureCount: 0, misprintCount: 0 },
    };
    const slide = makeSlide({ ...waiting, charts: [other] });

    expect(getViewerNotice({ slide, isOriginalShown: false })?.chart.id).toBe("other");
  });
});
