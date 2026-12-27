import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ChartBox, ChartChord } from "@/types/chart-reading";
import { ChordPicker } from "./chord-picker";

function makeChord(id: string, chord: string, box: ChartBox, erase: ChartBox[] = []): ChartChord {
  return { id, chord, box, erase, isSure: false, paper: "#ffffff", ink: "#111111" };
}

function findNameSpot(name: string): { x: number; y: number } {
  const label = screen.getByText(new RegExp(`^${name}`));

  return { x: Number(label.getAttribute("x")), y: Number(label.getAttribute("y")) };
}

describe("ChordPicker", () => {
  it("should put a chord's name beside it, so the lyric under it stays readable", () => {
    render(
      <ChordPicker chords={[makeChord("a", "G", [100, 100, 115, 120])]} onSelect={vi.fn()} />,
    );

    expect(findNameSpot("G").x).toBeGreaterThan(115);
    expect(findNameSpot("G").y).toBeLessThan(120);
  });

  it("should name only the chords that differ from what the page prints", () => {
    render(
      <ChordPicker
        chords={[
          { ...makeChord("a", "G", [100, 100, 115, 120]), isSure: true },
          { ...makeChord("b", "D", [200, 100, 215, 120]), isSure: true, printed: "Db" },
        ]}
        onSelect={vi.fn()}
      />,
    );

    expect(screen.queryByText(/^G/)).not.toBeInTheDocument();
    expect(screen.getByText(/^D/)).toBeInTheDocument();
  });

  it("should use the other side when handwriting is in the way", () => {
    const handwritten: ChartBox = [118, 95, 140, 125];

    render(
      <ChordPicker
        chords={[makeChord("a", "A", [100, 100, 115, 120], [handwritten])]}
        onSelect={vi.fn()}
      />,
    );

    expect(findNameSpot("A").x).toBeLessThan(100);
  });

  it("should go under the chord when both sides are taken", () => {
    render(
      <ChordPicker
        chords={[
          makeChord("a", "C", [82, 100, 97, 120]),
          makeChord("b", "G", [100, 100, 115, 120]),
          makeChord("c", "D", [118, 100, 133, 120]),
        ]}
        onSelect={vi.fn()}
      />,
    );

    expect(findNameSpot("G").y).toBeGreaterThan(120);
  });
});
