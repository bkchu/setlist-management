import { describe, expect, it } from "vitest";
import type { ChartReadingSummary } from "@/types/chart-reading";
import {
  countDoubts,
  describeKeyAuthor,
  describeKeyChange,
  describeKeyDoubt,
  describeOwnChart,
  describePreview,
  describeSongKey,
  describeStuckForPlayer,
  describeTeamChange,
  findNoticedChart,
  getChartNotice,
  getFixedReason,
} from "./chart-notice";

function makeChart(reading?: Partial<ChartReadingSummary>, musicalKey: string | undefined = "G") {
  return {
    name: "chart.jpg",
    musicalKey,
    reading: reading && {
      status: "ready" as const,
      key: "G",
      unsureCount: 0,
      misprintCount: 0,
      ...reading,
    },
  };
}

describe("getChartNotice", () => {
  it("should have nothing to say about a chart in its own key, or one that moved cleanly", () => {
    expect(
      getChartNotice({ chart: makeChart(), askedKey: "G", isReading: true }),
    ).toBeUndefined();
    expect(
      getChartNotice({ chart: makeChart({}), askedKey: "A", isReading: false }),
    ).toBeUndefined();
  });

  it("should ask about chords the page has wrong in its own key too, and only about those", () => {
    const chart = makeChart({ status: "review", unsureCount: 6, misprintCount: 4 });
    const blurry = makeChart({ status: "review", unsureCount: 6 });

    expect(getChartNotice({ chart, askedKey: "G", isReading: false })).toEqual({
      text: 'The app isn\'t sure of the 6 chords marked "?".',
      actions: [{ type: "check", label: "Check them", count: 6 }],
    });
    expect(getChartNotice({ chart: blurry, askedKey: "G", isReading: false })).toBeUndefined();
  });

  it("should not count one chord as several", () => {
    const chart = makeChart({ status: "review", unsureCount: 1 });

    expect(getChartNotice({ chart, askedKey: "A", isReading: false })).toEqual({
      text: 'The app isn\'t sure of the chord marked "?".',
      actions: [{ type: "check", label: "Check it", count: 1 }],
    });
  });

  it("should not offer to read a chart when that can't change its key", () => {
    const notice = getChartNotice({
      chart: makeChart(),
      askedKey: "A",
      isReading: false,
      isReadingPointless: true,
    });

    expect(notice).toEqual({ text: "This chart is in G.", actions: [] });
  });

  it.each([
    ["an unread chart", undefined, "read"],
    ["a chart that failed", { status: "failed" }, "read"],
    ["unsure chords", { status: "review", unsureCount: 2 }, "check"],
  ] as const)("should offer a next step for %s", (_name, reading, type) => {
    const notice = getChartNotice({ chart: makeChart(reading), askedKey: "A", isReading: false });

    expect(notice?.actions.map((action) => action.type)).toEqual([type]);
  });

  it("should offer another try on a chart without a key, though no other key can be asked for yet", () => {
    const chart = { ...makeChart({ status: "failed" }), musicalKey: undefined };

    expect(getChartNotice({ chart, askedKey: undefined, isReading: false })).toEqual({
      text: "Couldn't read this chart. A sharper photo or a PDF may work.",
      actions: [{ type: "read", label: "Try again" }],
    });
    expect(getChartNotice({ chart, askedKey: undefined, isReading: true })).toBeUndefined();
  });

  it("should offer another try when the chords did not load", () => {
    const notice = getChartNotice({
      chart: makeChart({}),
      askedKey: "A",
      isReading: false,
      hasLoadFailed: true,
    });

    expect(notice).toMatchObject({ actions: [{ type: "load" }] });
    expect(notice?.text).toContain("still in G");
  });

  it("should say that printed notes stay in their key", () => {
    const chart = makeChart({ status: "sheet_music" });

    expect(getChartNotice({ chart, askedKey: "A", isReading: false })).toEqual({
      text: "This chart is in G. The app can't change printed notes to A.",
      actions: [],
      isStuck: true,
    });
  });
});

describe("getChartNotice while a chart changes", () => {
  it("should name the key when the whole team waits for it", () => {
    const notice = getChartNotice({ chart: makeChart(), askedKey: "A", isReading: true });

    expect(notice?.text).toBe("Changing the chart to A, about 12 seconds.");
    expect(notice?.wait).toMatchObject({ key: "A", meanwhile: undefined });
  });

  it("should say what to play until a capo chart is there, when the page is in the team's key", () => {
    const notice = getChartNotice({
      chart: makeChart(),
      askedKey: "E",
      isReading: true,
      ownFret: 3,
    });

    expect(notice?.text).toBe("Changing your chart to capo 3 (E shapes), about 12 seconds.");
    expect(notice?.wait?.meanwhile).toBe("Until then, play without a capo.");
  });

  it("should not tell a guitarist to play a page that is in neither key", () => {
    const notice = getChartNotice({
      chart: makeChart(undefined, "D"),
      askedKey: "E",
      isReading: true,
      ownFret: 3,
    });

    expect(notice?.wait?.meanwhile).toBeUndefined();
  });
});

describe("countDoubts", () => {
  it("should count only notices that leave the chart fine to play from", () => {
    const unsure = makeChart({ status: "review", unsureCount: 3 });
    const failed = makeChart({ status: "failed" });
    const count = (chart: ReturnType<typeof makeChart>) =>
      countDoubts(getChartNotice({ chart, askedKey: "A", isReading: false })!);

    expect(count(unsure)).toBe(3);
    expect(count(failed)).toBe(0);
  });
});

describe("describeStuckForPlayer", () => {
  it("should give a guitarist the capo, and only when there is one", () => {
    expect(describeStuckForPlayer("E", "G")).toEqual({
      alert: "This chart is in E, not G.",
      text: "This chart is in E, not G.\nOn guitar, use capo 3.",
    });
    expect(describeStuckForPlayer("G", "E").text).toBe("This chart is in G, not E.");
  });
});

describe("findNoticedChart", () => {
  it("should find the first page with something to say", () => {
    const fine = makeChart({});
    const unsure = makeChart({ status: "review", unsureCount: 1 });

    expect(
      findNoticedChart([fine, unsure], { askedKey: "A", isReading: false })?.chart,
    ).toBe(unsure);
  });

  it("should pass over unsure chords to reach the page that holds the song back", () => {
    const unsure = makeChart({ status: "review", unsureCount: 2 });
    const failed = makeChart({ status: "failed" });
    const input = { askedKey: "A", isReading: false, isWrongKey: true };

    expect(findNoticedChart([unsure, failed], input)?.chart).toBe(failed);
  });

  it("should let a question on another page through a page that has no chords", () => {
    const input = { askedKey: "A", isReading: false, isWrongKey: true };
    const lyrics = makeChart({ status: "no_chords" });

    expect(findNoticedChart([lyrics, makeChart()], input)?.notice.actions[0].type).toBe("read");
  });

  it("should not say that the song stays in its key once the song has moved", () => {
    const input = { askedKey: "A", isReading: false, isWrongKey: false };
    const lyrics = makeChart({ status: "no_chords" });

    expect(findNoticedChart([lyrics, makeChart({})], input)).toBeUndefined();
  });

  it("should leave the key of a page nobody can read to the person looking at it", () => {
    const chart = { ...makeChart({ status: "sheet_music" }), musicalKey: undefined };
    const input = { askedKey: "A", isReading: false, isWrongKey: false };

    expect(findNoticedChart([chart], input)?.notice.text).toBe(
      "The app can't change printed notes to A. Check that this one is in A.",
    );
  });
});

describe("describeSongKey", () => {
  const file = { id: "a", path: "", type: "", size: 1, createdAt: "", updatedAt: "" };

  it("should say what the team will see, and nothing where the chart can't follow", () => {
    const song = { keyedFiles: { G: [{ ...makeChart({}), ...file }] } };
    const stuck = { keyedFiles: { G: [{ ...makeChart({ status: "sheet_music" }), ...file }] } };

    expect(describeSongKey(song, "A")).toBe("The original chart is in G. Everyone will see it in A.");
    expect(describeSongKey(song, "G")).toBe("The chart is in G.");
    expect(describeSongKey(stuck, "A")).toBe("");
  });

  it("should go by the chords on the page, not the key it was saved under", () => {
    const song = { keyedFiles: { G: [{ ...makeChart({ key: "D" }), ...file }] } };

    expect(describeSongKey(song, "D")).toBe("The chart is in D.");
  });
});

describe("getFixedReason", () => {
  it("should give a reason only when no other key could show anything", () => {
    const sheet = makeChart({ status: "sheet_music" });

    expect(getFixedReason([sheet], ["G"])).toBe("The app can't change printed notes to another key.");
    expect(getFixedReason([sheet], ["G", "A"])).toBeUndefined();
    expect(getFixedReason([makeChart()], ["G"])).toBeUndefined();
    expect(getFixedReason([], [])).toBeUndefined();
  });
});

describe("describeTeamChange", () => {
  it("should say that nobody gets a message, unless only the name changes", () => {
    expect(describeTeamChange("E", "C")).toBe(
      "The app won't message the team, so let them know.",
    );
    expect(describeTeamChange("F#", "Gb")).toBe("Same key, called Gb from now on.");
  });
});

describe("describeKeyChange", () => {
  it("should not call another name for the same key a change", () => {
    expect(describeKeyChange("D", "E")).toBe("The team's key changed from D to E.");
    expect(describeKeyChange("F#", "Gb")).toBeUndefined();
  });

  it.each([
    [{ name: "Sarah Kim", isYou: false }, "Sarah Kim changed the key from D to E yesterday."],
    [{ name: "Sarah Kim", isYou: true }, "You changed the key from D to E yesterday."],
    [{ isYou: false }, "The team's key changed from D to E yesterday."],
  ])("should say who changed it and when: %o", (author, text) => {
    const setAt = new Date(2026, 11, 27, 9).toISOString();

    expect(describeKeyChange("D", "E", { ...author, setAt }, new Date(2026, 11, 28, 21))).toBe(text);
  });
});

describe("describeKeyAuthor", () => {
  const now = new Date(2026, 11, 28, 21);
  const setAt = new Date(2026, 11, 28, 9).toISOString();

  it("should say who picked the key, and what it was before when it changed", () => {
    const author = { name: "Sarah Kim", isYou: false, setAt };

    expect(describeKeyAuthor("E", { ...author, previousKey: "D" }, now)).toBe(
      "Sarah Kim changed it from D to E today.",
    );
    expect(describeKeyAuthor("E", author, now)).toBe("Sarah Kim picked E today.");
    expect(describeKeyAuthor("E", { ...author, isYou: true }, now)).toBe("You picked E today.");
  });

  it("should say nothing when nobody knows who it was", () => {
    expect(describeKeyAuthor("E", undefined, now)).toBe("");
    expect(describeKeyAuthor("E", { isYou: false, setAt, previousKey: "D" }, now)).toBe("");
  });
});

describe("describeKeyDoubt", () => {
  it("should mention a capo only when one gets from the page to the key", () => {
    expect(describeKeyDoubt("D", "G")?.text).toMatch(/^A capo may make it sound in G/);
    expect(describeKeyDoubt("G", "D")?.text).toMatch(/^A capo may make it sound in D/);
    expect(describeKeyDoubt("G", "E")?.text).toBe("The chords look written in G. Keep E anyway?");
    expect(describeKeyDoubt("Em", "G")).toBeUndefined();
  });
});

describe("describePreview", () => {
  it("should say who sees another key and what ends it", () => {
    expect(describePreview("F", "leave this page")).toBe("Only you see it in F, until you leave this page.");
  });
});

describe("describeOwnChart", () => {
  const now = new Date(2026, 11, 28, 21);
  const at = (day: number) => new Date(2026, 11, day, 9).toISOString();

  it.each([
    ["A", at(28), "You picked capo 3 (A shapes) today, just for you."],
    ["A", at(27), "You picked capo 3 (A shapes) yesterday, just for you."],
    ["G", at(20), "You picked capo 5 (G shapes) on Dec 20, just for you."],
    ["G", undefined, "You picked capo 5 (G shapes), just for you."],
  ])("should say who picked a capo for %s shapes and when, picked at %s", (key, pickedAt, text) => {
    expect(describeOwnChart({ teamKey: "C", key, pickedAt }, now)).toEqual({
      text,
      undoLabel: "Back to no capo",
    });
  });

  it("should have nothing to say to someone who plays what the team plays", () => {
    expect(describeOwnChart({ teamKey: "C", key: "C" }, now)).toBeUndefined();
  });
});
