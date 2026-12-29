import { describe, expect, it } from "vitest";
import type { ChartReadingSummary } from "@/types/chart-reading";
import {
  describeOwnChart,
  describeShape,
  describeSongKey,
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

  it("should put the key question before everything else", () => {
    const chart = makeChart({ status: "review", key: "D", unsureCount: 3 });
    const notice = getChartNotice({ chart, askedKey: "A", isReading: false });

    expect(notice?.actions).toEqual([
      { type: "set-key", label: "Written in D", key: "D", isLikely: true },
      {
        type: "set-key",
        label: "Written in G",
        key: "G",
        doubt: {
          text: "A capo may make it sound in G, but the chords look written in D. Keep G anyway?",
          confirmLabel: "Keep G",
        },
      },
    ]);
  });

  it("should ask the same about a page in its own key, because its chords are in another", () => {
    const chart = makeChart({ key: "E" }, "D");
    const getText = (askedKey: string) =>
      getChartNotice({ chart, askedKey, isReading: false })?.text;

    expect(getText("F")).toBe(getText("D"));
    expect(getText("D")).toMatch(/^Is this chart written in E or D\? The chords look like E\./);
  });

  it("should ask about chords the page has wrong in its own key too, and only about those", () => {
    const chart = makeChart({ status: "review", unsureCount: 6, misprintCount: 4 });
    const blurry = makeChart({ status: "review", unsureCount: 6 });

    expect(getChartNotice({ chart, askedKey: "G", isReading: false })).toEqual({
      text: '4 chords may be wrong, marked "?".',
      actions: [{ type: "check", label: "Check chords" }],
    });
    expect(getChartNotice({ chart: blurry, askedKey: "G", isReading: false })).toBeUndefined();
  });

  it("should ask for the key of a page nobody can read it from without suggesting one", () => {
    const chart = { name: "chart.jpg", reading: makeChart({ status: "sheet_music" }).reading };
    const notice = getChartNotice({ chart, askedKey: "A", isReading: false });

    expect(notice?.actions.map(({ type }) => type)).toEqual(["pick-page-key"]);
  });

  it("should not offer to read a chart when that can't change its key", () => {
    const notice = getChartNotice({
      chart: makeChart(),
      askedKey: "A",
      isReading: false,
      isReadingPointless: true,
    });

    expect(notice).toEqual({ text: "This chart is written in G.", actions: [] });
  });

  it.each([
    ["an unread chart", undefined, "read"],
    ["a chart that failed", { status: "failed" }, "read"],
    ["unsure chords", { status: "review", unsureCount: 2 }, "check"],
  ] as const)("should offer a next step for %s", (_name, reading, type) => {
    const notice = getChartNotice({ chart: makeChart(reading), askedKey: "A", isReading: false });

    expect(notice?.actions.map((action) => action.type)).toEqual([type]);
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

  it("should say that sheet music stays in its key", () => {
    const chart = makeChart({ status: "sheet_music" });

    expect(getChartNotice({ chart, askedKey: "A", isReading: false })).toEqual({
      text: "Sheet music can't change key, so this stays in G.",
      actions: [],
    });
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
});

describe("findNoticedChart with a page that holds the song back", () => {
  it("should pass over unsure chords to reach the page that is stuck", () => {
    const unsure = makeChart({ status: "review", unsureCount: 2 });
    const failed = makeChart({ status: "failed" });
    const input = { askedKey: "A", isReading: false, isWrongKey: true };

    expect(findNoticedChart([unsure, failed], input)?.chart).toBe(failed);
  });
});

describe("findNoticedChart with a page that has no chords", () => {
  const lyrics = makeChart({ status: "no_chords" });

  it("should let the question on another page through", () => {
    const doubtful = makeChart({ status: "review", key: "D" });
    const input = { askedKey: "A", isReading: false, isWrongKey: true };

    expect(findNoticedChart([lyrics, doubtful], input)?.chart).toBe(doubtful);
    expect(findNoticedChart([lyrics, makeChart()], input)?.notice.actions[0].type).toBe("read");
  });

  it("should not say that the song stays in its key once the song has moved", () => {
    const input = { askedKey: "A", isReading: false, isWrongKey: false };

    expect(findNoticedChart([lyrics, makeChart({})], input)).toBeUndefined();
  });
});

describe("describeSongKey", () => {
  it("should not measure a distance from a key nobody is sure of", () => {
    const file = {
      ...makeChart({ status: "review", key: "D" }),
      id: "a",
      path: "",
      type: "",
      size: 1,
      createdAt: "",
      updatedAt: "",
    };

    expect(describeSongKey({ keyedFiles: { G: [file] } }, "A")).toBe(
      "First, set the key this chart is written in.",
    );
  });
});

describe("getFixedReason", () => {
  it("should give a reason only when no other key could show anything", () => {
    const sheet = makeChart({ status: "sheet_music" });

    expect(getFixedReason([sheet], ["G"])).toContain("stays in G");
    expect(getFixedReason([sheet], ["G", "A"])).toBeUndefined();
    expect(getFixedReason([makeChart()], ["G"])).toBeUndefined();
    expect(getFixedReason([], [])).toBeUndefined();
  });
});

describe("describeTeamChange", () => {
  it("should say how far everyone moves, or that only the name changes", () => {
    expect(describeTeamChange("E", "C")).toBe("E to C for the whole team, 4 half steps down.");
    expect(describeTeamChange("F#", "Gb")).toBe("Same key, called Gb for the whole team.");
  });
});

describe("describeOwnChart", () => {
  const now = new Date(2026, 11, 28, 21);
  const at = (day: number) => new Date(2026, 11, day, 9).toISOString();

  it.each([
    ["A", at(28), "You picked capo 3, A shapes today.", "Remove capo"],
    ["A", at(27), "You picked capo 3, A shapes yesterday.", "Remove capo"],
    ["E", at(20), "You switched your chart to E on Dec 20.", "Back to C"],
    ["E", undefined, "You switched your chart to E.", "Back to C"],
  ])("should say who changed a chart to %s and when, picked at %s", (key, pickedAt, text, undoLabel) => {
    expect(describeOwnChart({ teamKey: "C", key, pickedAt }, now)).toEqual({ text, undoLabel });
  });
});

describe("describeShape", () => {
  it("should name the capo that makes a key sound like the team's", () => {
    expect(describeShape("E", "D")).toBe("D shapes, capo 2");
    expect(describeShape("E", "F")).toBe("F chords");
  });
});
