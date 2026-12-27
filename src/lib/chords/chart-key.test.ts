import { describe, expect, it } from "vitest";
import type { KeyedSongFiles, SongFile } from "@/types";
import type { ChartReadingStatus } from "@/types/chart-reading";
import {
  listCharts,
  listChartsToReadAhead,
  isMovable,
  listDoubtfulKeys,
  needsKeyAnswer,
  pickCharts,
  toChartLabel,
} from "./chart-key";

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
    ...(status ? { reading: { status, unsureCount: 0, misprintCount: 0 } } : {}),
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

  it.each(["failed", "reading", "sheet_music"] as const)(
    "should show the chart as uploaded and in the wrong key when one of its pages is %s",
    (status) => {
      const keyedFiles = { G: [makeFile("page-1", "ready"), makeFile("page-2", status)] };
      const pick = pickCharts({ keyedFiles }, "E");

      expect(namesOf(pick.files)).toEqual(["page-1", "page-2"]);
      expect(pick.shift).toBeUndefined();
      expect(pick.isWrongKey).toBe(true);
    },
  );

  it("should move a chart with unsure chords, but not one whose own key is in doubt", () => {
    const unsure = makeFile("unsure", "review");
    const doubtful: SongFile = {
      ...makeFile("doubtful"),
      reading: { status: "review", key: "D", unsureCount: 0, misprintCount: 0 },
    };

    expect(pickCharts({ keyedFiles: { G: [unsure] } }, "E").shift).toEqual({ from: "G", to: "E" });

    const pick = pickCharts({ keyedFiles: { A: [makeFile("a.jpg")], G: [doubtful] } }, "E");

    expect(namesOf(pick.files)).toEqual(["doubtful"]);
    expect(pick).toMatchObject({ isWrongKey: true });
    expect(pick.shift).toBeUndefined();
    expect(pick.unread).toBeUndefined();
  });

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

describe("pickCharts for charts nobody has read", () => {
  it("should name the pages to read, leaving out the ones already read", () => {
    const pages = [makeFile("1.jpg", "ready"), makeFile("2.jpg"), makeFile("3.pdf", "failed")];
    const pick = pickCharts({ keyedFiles: { G: pages } }, "E");

    expect(pick.isWrongKey).toBe(true);
    expect(namesOf(pick.unread ?? [])).toEqual(["2.jpg", "3.pdf"]);
  });

  it("should prefer a chart that can be read over sheet music that was added first", () => {
    const keyedFiles = { G: [makeFile("staff.jpg", "sheet_music")], D: [makeFile("d.jpg")] };

    expect(namesOf(pickCharts({ keyedFiles }, "E").files)).toEqual(["d.jpg"]);
  });

  it("should read a chart nobody named a key for", () => {
    const pick = pickCharts({ files: [makeFile("loose.jpg")], keyedFiles: {} }, "E");

    expect(namesOf(pick.unread ?? [])).toEqual(["loose.jpg"]);
  });

  it("should not read anything for a key a chart was uploaded in", () => {
    expect(pickCharts({ keyedFiles: { E: [makeFile("e.jpg")] } }, "E").unread).toBeUndefined();
  });

  it("should not start again on a chart that is being read", () => {
    const pick = pickCharts({ keyedFiles: { G: [makeFile("g.jpg", "reading")] } }, "E");

    expect(pick.unread).toEqual([]);
  });
});

describe("listChartsToReadAhead", () => {
  it("should list the pages nobody has read, leaving out a page that failed", () => {
    const pages = [makeFile("1.jpg"), makeFile("2.jpg", "failed"), makeFile("3.jpg", "ready")];

    expect(namesOf(listChartsToReadAhead({ keyedFiles: { G: pages } }))).toEqual(["1.jpg"]);
  });

  it("should list nothing when another chart of the song can move already", () => {
    const keyedFiles = { G: [makeFile("g.jpg")], D: [makeFile("d.jpg", "ready")] };

    expect(listChartsToReadAhead({ keyedFiles })).toEqual([]);
  });
});

describe("needsKeyAnswer", () => {
  const makeRead = (musicalKey: string, key: string): SongFile => ({
    ...makeFile("chart.jpg"),
    musicalKey,
    reading: { status: "ready", key, unsureCount: 0, misprintCount: 0 },
  });

  it.each(["Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B", "C", "Db"])(
    "should ask about chords in D that are saved as %s, and not move them until then",
    (musicalKey) => {
      const file = makeRead(musicalKey, "D");

      expect(needsKeyAnswer(file)).toBe(true);
      expect(isMovable(file)).toBe(false);
      expect(pickCharts({ keyedFiles: { [musicalKey]: [file] } }, "A").shift).toBeUndefined();
    },
  );

  it.each([
    ["C", "C"],
    ["E", "Em"],
    ["C", "Am"],
  ])("should accept a chart saved as %s with chords in %s", (musicalKey, key) => {
    expect(needsKeyAnswer(makeRead(musicalKey, key))).toBe(false);
  });
});

describe("listDoubtfulKeys", () => {
  it("should name both keys until someone says which one the page is in", () => {
    const file = { ...makeFile("page", "review"), musicalKey: "D" };
    const reading = { ...file.reading!, key: "Em" };

    expect(listDoubtfulKeys({ ...file, reading })).toEqual(["D", "E"]);
    expect(listDoubtfulKeys(file)).toEqual([]);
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
