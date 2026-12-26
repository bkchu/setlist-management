import { describe, expect, it } from "vitest";
import type { SlideItem } from "@/types";
import { getKeyMessage, hasDrawnChords } from "./viewer-key-message";

function buildSlide(overrides: Partial<SlideItem> = {}): SlideItem {
  return {
    id: "file-1",
    key: "chart.png",
    name: "chart.png",
    path: "chart.png",
    url: "https://example.test/chart.png",
    type: "image",
    size: 1,
    created_at: "",
    song_id: "song-1",
    musicalKey: "G",
    keyInfo: "E",
    shift: { from: "G", to: "E" },
    chordPages: [{ page: 1, chords: [] }],
    ...overrides,
  };
}

const describeSlide = (slide: SlideItem, extra: Partial<Parameters<typeof getKeyMessage>[0]> = {}) =>
  getKeyMessage({ slide, teamKey: "E", isOriginalShown: false, ...extra });

describe("getKeyMessage", () => {
  it("should say nothing when the chart shows the team's key", () => {
    expect(describeSlide(buildSlide())).toBeUndefined();
  });

  it("should name both keys and the capo when a person views their own key", () => {
    const slide = buildSlide({ keyInfo: "D", shift: { from: "G", to: "D" } });

    expect(describeSlide(slide)).toEqual({
      text: "Team key E. You're viewing D (capo 2).",
      action: "drop-own-key",
      actionLabel: "Back to E",
    });
  });

  it("should say which key is on screen while the chart is shown as uploaded", () => {
    expect(describeSlide(buildSlide(), { isOriginalShown: true })).toEqual({
      text: "Shown as uploaded, in G.",
      action: "hide-original",
      actionLabel: "Show in E",
    });
  });

  it("should warn when the chart is not in the key on the setlist", () => {
    const slide = buildSlide({ isWrongKey: true, shift: undefined, chordPages: undefined });

    expect(describeSlide(slide)?.text).toBe("This chart is in G, not E.");
  });

  it("should offer to show an unread chart in the key that was asked for", () => {
    const slide = buildSlide({ isWrongKey: true, shift: undefined, canReadChords: true });

    expect(describeSlide(slide)).toEqual({
      text: "This chart is in G, not E.",
      action: "read",
      actionLabel: "Show in E",
    });
  });

  it("should say the chart is about to change while its chords are read", () => {
    const slide = buildSlide({ isWrongKey: true, shift: undefined, isReadingChords: true });

    expect(describeSlide(slide)?.text).toBe(
      "Changing to E. This takes about 15 seconds.",
    );
  });

  it("should say what is left to do when a read chart has to be checked", () => {
    const slide = buildSlide({
      isWrongKey: true,
      shift: undefined,
      reading: { status: "review", unsureCount: 2, needsKeyCheck: false },
    });

    expect(describeSlide(slide)?.text).toBe(
      "This chart is in G, not E. This chart has to be checked first. Open the song to check it.",
    );
  });

  it("should warn when the chords to draw could not be loaded", () => {
    expect(describeSlide(buildSlide({ chordPages: undefined }))?.text).toBe(
      "This chart is in G, not E.",
    );
  });

  it("should not warn while the chords are still loading", () => {
    const slide = buildSlide({ chordPages: undefined, isLoadingChords: true });

    expect(describeSlide(slide)).toBeUndefined();
  });

  it("should pass on that the team's key changed", () => {
    expect(describeSlide(buildSlide(), { changeNotice: "Key changed, D to E" })).toEqual({
      text: "Key changed, D to E",
    });
  });
});

describe("hasDrawnChords", () => {
  it("should be false for a chart in its own key that nobody corrected", () => {
    expect(hasDrawnChords(buildSlide({ shift: undefined }))).toBe(false);
  });
});
