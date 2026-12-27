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

  it("should take the whole patch a chord is printed on away and put one around the new name", () => {
    const chord = {
      ...makeChord("a", "D", [100, 100, 115, 120]),
      paper: "#f1f1f6",
      patch: { box: [92, 90, 123, 130] as ChartBox, page: "#ffffff" },
    };
    const [{ covers }] = layOutChords([chord], { from: "D", to: "Eb" });
    const [page, patch] = covers;

    expect(covers).toHaveLength(2);
    expect(page.color).toBe("#ffffff");
    expect(page.left).toBeLessThan(92);
    expect(page.top + page.height).toBeGreaterThan(130);
    expect(patch.color).toBe("#f1f1f6");
    // Eb is wider than D, with the same space after it.
    expect(patch.left + patch.width).toBeGreaterThan(123);
  });

  it("should not widen the cover of a tall pen stroke, which would cut into the lyric beside it", () => {
    const stroke: ChartBox = [150, 60, 154, 120];
    const [{ covers }] = layOutChords(
      [{ ...makeChord("a", "D", [100, 100, 115, 120]), erase: [stroke] }],
      { from: "D", to: "E" },
    );
    const widest = Math.max(...covers.map(({ left, width }) => left + width));

    expect(widest).toBeGreaterThanOrEqual(154);
    expect(widest).toBeLessThan(155);
  });

  it("should keep the cover of a tall handwritten chord as close as that of a printed one", () => {
    const printed = ["b", "c"].map((id, index) =>
      makeChord(id, "A", [300 + index * 100, 100, 315 + index * 100, 120]),
    );
    const [tall, usual] = layOutChords([makeChord("a", "D", [100, 80, 140, 140]), ...printed], {
      from: "D",
      to: "E",
    });

    expect(80 - tall.covers[0].top).toBeCloseTo(100 - usual.covers[0].top);
  });

  it("should mark a chord nobody is sure of, in a color of its own", () => {
    const sure = makeChord("a", "D", [100, 100, 115, 120]);
    const unsure = { ...makeChord("b", "A", [300, 100, 315, 120]), isSure: false };
    const onDark = { ...unsure, id: "c", paper: "#000000" };
    const [plain, light, dark] = layOutChords([sure, unsure, onDark], { from: "D", to: "E" });

    expect([plain.text, light.text, dark.text]).toEqual(["E", "B?", "B?"]);
    expect(plain.color).toBe("#111111");
    expect(new Set([plain.color, light.color, dark.color]).size).toBe(3);
  });

  it("should draw only the chords the page has wrong when the chart is in its own key", () => {
    const chords = [
      makeChord("a", "D", [100, 100, 115, 120]),
      { ...makeChord("b", "Bm", [200, 100, 230, 120]), isEdited: true },
      { ...makeChord("c", "A", [300, 100, 315, 120]), printed: "G", isSure: false },
      { ...makeChord("d", "E", [400, 100, 415, 120]), printed: "D" },
      { ...makeChord("e", "G", [500, 100, 515, 120]), isSure: false },
    ];

    expect(layOutChords(chords, undefined).map(({ text }) => text)).toEqual(["Bm", "A?", "E"]);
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

  it("should draw the names on one line in one size, and leave other lines nearly as large as the page's own", () => {
    const chords = [
      makeChord("a", "Em7", [100, 100, 145, 120]),
      makeChord("b", "A", [140, 100, 154, 120]),
      makeChord("c", "D", [600, 100, 615, 120]),
      makeChord("d", "G", [100, 300, 115, 320]),
    ];
    const [tight, next, far, otherLine] = layOutChords(chords, { from: "D", to: "E" });
    const [alone] = layOutChords([makeChord("a", "D", [100, 100, 115, 120])], { from: "D", to: "E" });

    expect(next.fontSize).toBe(tight.fontSize);
    expect(far.fontSize).toBe(tight.fontSize);
    expect(otherLine.fontSize).toBeGreaterThan(tight.fontSize);
    expect(otherLine.fontSize).toBeCloseTo(alone.fontSize * 0.85);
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
