import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ChartChord } from "@/types/chart-reading";
import { ChordLayer } from "./chord-layer";

describe("ChordLayer", () => {
  it("should clear old patches before it draws new ones, whichever chord comes first", () => {
    const bare: ChartChord = {
      id: "bare",
      chord: "C",
      box: [50, 50, 70, 70],
      erase: [],
      isSure: true,
      paper: "#214488",
      ink: "#ffffff",
    };
    const patched: ChartChord = {
      ...bare,
      id: "patched",
      box: [200, 50, 220, 70],
      patch: { box: [195, 45, 225, 75], page: "#ffffff" },
    };
    const { container } = render(
      <ChordLayer chords={[bare, patched]} shift={{ from: "C", to: "D" }} />,
    );
    const colors = [...container.querySelectorAll("path")].map((path) => path.getAttribute("fill"));

    expect(colors).toEqual(["#ffffff", "#214488"]);
  });
});
