import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { SundaySetlistLogo } from "@/components/SundaySetlistLogo";

function renderLogo(size: number) {
  render(<SundaySetlistLogo size={size} />);
  const logo = screen.getByRole("img", { name: "The Sunday Setlist" });
  const strokes = logo.querySelectorAll("g path");

  return { logo, strokes };
}

describe("SundaySetlistLogo", () => {
  it("should draw two heavy lines below 24px so the mark stays readable", () => {
    const { logo, strokes } = renderLogo(16);

    expect(logo).toHaveAttribute("width", "16");
    expect(strokes).toHaveLength(2);
    expect(logo.querySelector("g")).toHaveAttribute("stroke-width", "4.25");
  });

  it("should draw four lines from 24px up, using the drawing made for each size", () => {
    expect(renderLogo(28).logo.querySelector("g")).toHaveAttribute("stroke-width", "2.25");
  });

  it("should use the 32px drawing from 30px to 39px", () => {
    const { strokes, logo } = renderLogo(32);

    expect(strokes).toHaveLength(4);
    expect(logo.querySelector("g")).toHaveAttribute("stroke-width", "2.22");
  });

  it("should use the master drawing at 40px and above", () => {
    const { strokes, logo } = renderLogo(120);

    expect(strokes).toHaveLength(4);
    expect(logo).toHaveAttribute("height", "120");
    expect(logo.querySelector("g")).toHaveAttribute("stroke-width", "1.88");
  });
});
