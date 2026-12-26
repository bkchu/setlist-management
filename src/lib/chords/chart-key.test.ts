import { describe, expect, it } from "vitest";
import type { KeyedSongFiles, SongFile } from "@/types";
import type { ChartReadingStatus } from "@/types/chart-reading";
import { listCharts, pickCharts, toChartLabel } from "./chart-key";

let fileCount = 0;

function makeFile(name: string, status?: ChartReadingStatus): SongFile {
  fileCount += 1;

  return {
    id: name,
    name,
    path: name,
    type: "image/jpeg",
    size: 1,
    createdAt: new Date(fileCount * 1000).toISOString(),
    updatedAt: new Date(fileCount * 1000).toISOString(),
    ...(status ? { reading: { status, unsureCount: 0, needsKeyCheck: false } } : {}),
  };
}

function namesOf(files: SongFile[]): string[] {
  return files.map((file) => file.name);
}

describe("pickCharts", () => {
  it("should show the charts written in the asked key as uploaded, read or not", () => {
    const keyedFiles: KeyedSongFiles = {
      G: [makeFile("g-ready", "ready")],
      E: [makeFile("e-1"), makeFile("e-2")],
    };
    const pick = pickCharts({ keyedFiles }, "E");

    expect(namesOf(pick.files)).toEqual(["e-1", "e-2"]);
    expect(pick.shift).toBeUndefined();
    expect(pick.isWrongKey).toBe(false);
  });

  it("should treat F# and Gb as one key", () => {
    const pick = pickCharts({ keyedFiles: { "F#": [makeFile("f-sharp", "ready")] } }, "Gb");

    expect(namesOf(pick.files)).toEqual(["f-sharp"]);
    expect(pick.shift).toBeUndefined();
  });

  it("should move the first chart whose chords are all known", () => {
    const keyedFiles: KeyedSongFiles = {
      G: [makeFile("g-unread")],
      D: [makeFile("d-page-1", "ready"), makeFile("d-page-2", "no_chords")],
      C: [makeFile("c", "ready")],
    };
    const pick = pickCharts({ keyedFiles }, "E");

    expect(namesOf(pick.files)).toEqual(["d-page-1", "d-page-2"]);
    expect(pick.shift).toEqual({ from: "D", to: "E" });
  });

  it.each(["review", "failed", "reading", "sheet_music"] as const)(
    "should show the chart as uploaded and in the wrong key when one of its pages is %s",
    (status) => {
      const keyedFiles = { G: [makeFile("page-1", "ready"), makeFile("page-2", status)] };
      const pick = pickCharts({ keyedFiles }, "E");

      expect(namesOf(pick.files)).toEqual(["page-1", "page-2"]);
      expect(pick.shift).toBeUndefined();
      expect(pick.isWrongKey).toBe(true);
    },
  );

  it("should fall back to charts nobody named a key for", () => {
    const pick = pickCharts({ files: [makeFile("sheet", "sheet_music")], keyedFiles: {} }, "E");

    expect(namesOf(pick.files)).toEqual(["sheet"]);
    expect(pick.isWrongKey).toBe(true);
  });

  it("should give nothing for a song without charts or a row without a key", () => {
    expect(pickCharts({ keyedFiles: {} }, "E")).toEqual({ files: [], isWrongKey: false });
    expect(pickCharts({ keyedFiles: { G: [makeFile("g")] } }, "")).toEqual({
      files: [],
      isWrongKey: false,
    });
  });
});

describe("listCharts", () => {
  it("should list every chart in the order it was added, with the key it is in", () => {
    const first = makeFile("first");
    const second = makeFile("second");
    const third = makeFile("third");
    const charts = listCharts({ files: [second], keyedFiles: { A: [third], G: [first] } });

    expect(charts.map((chart) => [chart.name, chart.musicalKey])).toEqual([
      ["first", "G"],
      ["second", undefined],
      ["third", "A"],
    ]);
  });
});

describe("toChartLabel", () => {
  it.each([
    ["D", "D"],
    ["Em", "E"],
    ["G#m", "Ab"],
    ["D#m", "Eb"],
    ["C#m", "C#"],
    ["Bbm", "Bb"],
  ])("should file a song in %s under %s", (key, label) => {
    expect(toChartLabel(key)).toBe(label);
  });
});
