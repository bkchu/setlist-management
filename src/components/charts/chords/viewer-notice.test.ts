import { describe, expect, it } from "vitest";
import type { SlideItem } from "@/types";
import {
  getKeyOnScreen,
  getTeamShift,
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
  it("should correct a page in its own key too", () => {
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

    expect(
      hasDrawnChords(makeSlide({ shift: undefined, chordPages: [{ page: 1, chords: [leftOver] }] })),
    ).toBe(true);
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

describe("getTeamShift", () => {
  it("should move a chart to the team's key, and not at all when it is in it already", () => {
    expect(getTeamShift(makeSlide(), "E")).toEqual({ from: "D", to: "E" });
    expect(getTeamShift(makeSlide(), "D")).toBeUndefined();
    expect(getTeamShift(makeSlide(), undefined)).toBeUndefined();
  });
});

describe("getViewerNotice", () => {
  const unsure = { status: "review" as const, key: "D", unsureCount: 2, misprintCount: 0 };
  const sheetMusic = { ...unsure, status: "sheet_music" as const, unsureCount: 0 };
  const input = { teamKey: "E", isOriginalShown: false };

  it("should say nothing when the chart is in the asked key", () => {
    expect(getViewerNotice({ slide: makeSlide(), isOriginalShown: false })).toBeUndefined();
  });

  it("should say nothing while the chords are being fetched", () => {
    const slide = makeSlide({ isLoadingChords: true });

    expect(
      getViewerNotice({ ...input, slide, change: { text: "Sarah changed it." } }),
    ).toBeUndefined();
  });

  it.each([
    ["the team's key", "E", "Back to E"],
    ["a capo", "C", "Back to capo 4"],
  ])("should say which key the original is in and lead back to %s", (_name, keyInfo, label) => {
    const slide = makeSlide({ keyInfo });

    expect(getViewerNotice({ ...input, slide, isOriginalShown: true })?.notice).toEqual({
      text: "This is the original chart, in D, not E.\nOnly you see it.",
      actions: [{ type: "hide-original", label }],
    });
  });

  it("should let doubted chords be checked against the original", () => {
    const slide = makeSlide({ reading: unsure });

    expect(
      getViewerNotice({ ...input, slide, isOriginalShown: true })?.notice.actions.map(
        ({ type }) => type,
      ),
    ).toEqual(["hide-original", "check"]);
  });

  it("should offer the capo this person last played the song with, at today's fret", () => {
    expect(getViewerNotice({ ...input, slide: makeSlide(), lastOwnKey: "C" })?.notice).toEqual({
      text: "Last time you played this with a capo.",
      actions: [{ type: "keep-own-key", label: "Use capo 4", detail: "C shapes", key: "C" }],
    });
    expect(getViewerNotice({ ...input, slide: makeSlide(), lastOwnKey: "E" })).toBeUndefined();
    // No capo gets from F down to E.
    expect(getViewerNotice({ ...input, slide: makeSlide(), lastOwnKey: "F" })).toBeUndefined();
    expect(
      getViewerNotice({ ...input, slide: makeSlide({ keyInfo: "C" }), lastOwnKey: "C" }),
    ).toBeUndefined();
  });

  it("should put the last capo before chords to check, but not before a chart that is stuck", () => {
    const getTypes = (slide: SlideItem) =>
      getViewerNotice({ ...input, slide, lastOwnKey: "C" })?.notice.actions.map(({ type }) => type);

    expect(getTypes(makeSlide({ reading: unsure }))).toEqual(["keep-own-key"]);
    expect(getTypes(makeSlide({ ...waiting, reading: sheetMusic }))).toEqual(["add-chart"]);
  });

  it("should say who changed the key, then what to do with a capo that no longer fits", () => {
    const { notice } =
      getViewerNotice({
        ...input,
        slide: makeSlide({ reading: unsure }),
        change: {
          text: "Sarah changed the key from C to E.",
          dropped: { oldFret: 3, fret: 2, shapeKey: "D" },
        },
      }) ?? {};

    expect(notice?.text).toBe(
      "Sarah changed the key from C to E.\nTake capo 3 off and play what you see.",
    );
    expect(notice?.actions).toEqual([
      { type: "keep-own-key", label: "Or use capo 2", detail: "D shapes", key: "D" },
    ]);
  });

  it("should tell someone whose shapes became the team's key to keep playing them", () => {
    const { notice } =
      getViewerNotice({
        ...input,
        slide: makeSlide(),
        change: {
          text: "Sarah changed the key from G to E.",
          dropped: { oldFret: 3, shapeKey: "E" },
        },
      }) ?? {};

    expect(notice?.text).toContain("Take capo 3 off and play the same E shapes.");
    expect(notice?.actions).toEqual([]);
  });

  it("should give the key back for everyone only to whoever just changed it", () => {
    const change = { text: "You changed the key from G to E." };
    const getLabels = (undoKey?: string) =>
      getViewerNotice({ ...input, slide: makeSlide(), change, undoKey })?.notice.actions.map(
        ({ label }) => label,
      );

    expect(getLabels("G")).toEqual(["Back to G for everyone"]);
    expect(getLabels()).toEqual([]);
  });

  it("should tell a player what to do with a chart that can't change, and that a new one is for everyone", () => {
    const slide = makeSlide({ ...waiting, reading: sheetMusic });

    expect(getViewerNotice({ ...input, slide })?.notice).toMatchObject({
      alert: "This chart is in D, not E.",
      text: "This chart is in D, not E.\nOn guitar, use capo 2.",
      actions: [{ type: "add-chart", label: "Add a chart in E for everyone" }],
    });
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
      reading: sheetMusic,
    };
    const slide = makeSlide({ ...waiting, charts: [other] });

    expect(getViewerNotice({ slide, isOriginalShown: false })?.chart.id).toBe("other");
  });
});
