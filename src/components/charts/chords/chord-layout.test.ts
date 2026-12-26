import { describe, expect, it } from "vitest";
import type { ChartBox, ChartChord } from "@/types/chart-reading";
import { layOutChords } from "./chord-layout";

function makeChord(id: string, chord: string, box: ChartBox): ChartChord {
  return { id, chord, box, erase: [], isSure: true, paper: "#ffffff", ink: "#111111" };
}

describe("layOutChords", () => {
  it("should draw every chord in the new key and cover the printed and handwritten ones", () => {
    const handwritten: ChartBox = [140, 90, 180, 130];
    const chords = [
      { ...makeChord("a", "D", [100, 100, 115, 120]), erase: [handwritten] },
      makeChord("b", "A/C#", [300, 100, 350, 120]),
    ];
    const drawn = layOutChords(chords, { from: "D", to: "E" });

    expect(drawn.map(({ text }) => text)).toEqual(["E", "B/D#"]);

    const hides = (box: ChartBox) =>
      drawn[0].covers.some(
        ({ left, top, width, height }) =>
          left <= box[0] && top <= box[1] && left + width >= box[2] && top + height >= box[3],
      );

    expect(hides([100, 100, 115, 120])).toBe(true);
    expect(hides(handwritten)).toBe(true);
  });

  it("should draw only fixed chords when the chart is in its own key", () => {
    const chords = [
      makeChord("a", "D", [100, 100, 115, 120]),
      { ...makeChord("b", "Bm", [200, 100, 230, 120]), isEdited: true },
    ];

    expect(layOutChords(chords, undefined).map(({ text }) => text)).toEqual(["Bm"]);
  });

  it("should shrink a longer name so it stays clear of the next chord", () => {
    const crowded = [
      makeChord("a", "Em7", [100, 100, 145, 120]),
      makeChord("b", "A", [152, 100, 166, 120]),
    ];
    const roomy = [crowded[0], makeChord("b", "A", [400, 100, 414, 120])];
    const shift = { from: "D", to: "E" };
    const [tight] = layOutChords(crowded, shift);
    const [free] = layOutChords(roomy, shift);

    expect(tight.text).toBe("F#m7");
    expect(tight.fontSize).toBeLessThan(free.fontSize);
    expect(tight.fontSize).toBeGreaterThan(free.fontSize * 0.59);
  });

  it("should keep a large handwritten chord near the size of the printed ones", () => {
    const chords = [
      makeChord("a", "D", [100, 100, 115, 120]),
      makeChord("b", "G", [200, 100, 215, 120]),
      makeChord("c", "A", [300, 80, 360, 140]),
    ];
    const drawn = layOutChords(chords, { from: "D", to: "C" });

    expect(drawn[2].fontSize).toBeLessThan(drawn[0].fontSize * 1.3);
  });
});
