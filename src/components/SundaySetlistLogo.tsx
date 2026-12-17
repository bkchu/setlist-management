import { SVGProps } from "react";
import { DRAWINGS, TILE_PATH } from "./SundaySetlistLogo.paths";

const TILE = "#241E1A";
const HONEY = "#E8AA4E";

interface SundaySetlistLogoProps extends Omit<SVGProps<SVGSVGElement>, "width" | "height"> {
  /** Rendered width and height in CSS pixels. */
  size: number;
}

/** The Sunday Setlist mark: an S drawn in parallel honey lines on a charcoal tile, using the drawing made for that size. */
function SundaySetlistLogo({ size, ...props }: SundaySetlistLogoProps) {
  const drawing =
    DRAWINGS.find((candidate) => size <= candidate.maxSize) ?? DRAWINGS[DRAWINGS.length - 1];

  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="The Sunday Setlist"
      {...props}
    >
      <path fill={TILE} d={TILE_PATH} />
      <g
        fill="none"
        stroke={HONEY}
        strokeWidth={drawing.strokeWidth}
        strokeLinecap="butt"
        strokeLinejoin="round"
      >
        {drawing.strokes.map((stroke) => (
          <path key={stroke} d={stroke} />
        ))}
      </g>
    </svg>
  );
}

export { SundaySetlistLogo };
