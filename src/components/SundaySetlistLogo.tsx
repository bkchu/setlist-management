import { SVGProps } from "react";

interface SundaySetlistLogoProps extends SVGProps<SVGSVGElement> {
  /**
   * `mono` (default) — warm off-white tile, warm-black `s`. The everyday mark.
   * `accent` — honey tile, warm-black `s`. Used sparingly for marketing surfaces.
   */
  variant?: "mono" | "accent";
}

const TILE_FILL_MONO = "oklch(92% 0.008 60)";
const TILE_FILL_ACCENT = "oklch(78% 0.13 75)";
const GLYPH_FILL = "oklch(14% 0.008 60)";

/**
 * The Sunday Setlist mark — a bold lowercase `s` inside a rounded chip.
 *
 * The chip + mono character is the product's signature UI element (the key
 * chip on every song row). The brand inherits the same shape and weight so
 * the mark reads at favicon scale and belongs alongside Linear, Notion, and
 * Things 3 — confident, document-feeling, no flourish.
 *
 * Size is controlled by SVG width/height or a parent `h-* w-*` class. Colors
 * are baked into the symbol; `className` is used for sizing only.
 */
export function SundaySetlistLogo({
  variant = "mono",
  className,
  ...props
}: SundaySetlistLogoProps) {
  const tileFill = variant === "accent" ? TILE_FILL_ACCENT : TILE_FILL_MONO;

  return (
    <svg
      viewBox="0 0 100 100"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="The Sunday Setlist"
      {...props}
    >
      <rect width="100" height="100" rx="22" ry="22" fill={tileFill} />
      <text
        x="50"
        y="50"
        dy=".35em"
        textAnchor="middle"
        fontFamily='"Geist", "Geist Sans", ui-sans-serif, system-ui, -apple-system, sans-serif'
        fontWeight={700}
        fontSize={72}
        fill={GLYPH_FILL}
      >
        s
      </text>
    </svg>
  );
}

export default SundaySetlistLogo;
