import type { ChartBox, ChartChord } from "@/types/chart-reading";
import { PAGE_UNITS } from "@/components/charts/ink/ink-types";

interface ChordCloseUpProps {
  chord: ChartChord;
  /** A picture of the page the chord is on. */
  pageUrl: string;
  /** Leaves room for the chord's name next to it. */
  isBesideName?: boolean;
}

const HEIGHT = 56;
// Two of them fit beside each other on a phone.
const WIDEST = 156;
const WIDEST_BESIDE_NAME = 100;

/** Finds the part of the page that shows a chord with everything read as part of it, such as handwriting beside the print, and some of what is around it. */
function findView({ box, erase }: ChartChord): ChartBox {
  const boxes = [box, ...erase];
  const room = (box[3] - box[1]) * 0.7;
  // Lines of a chart stand close together, and part of the one above reads as part of the chord.
  const roomAcross = room * 0.45;

  return [
    Math.max(0, Math.min(...boxes.map(([left]) => left)) - room * 1.5),
    Math.max(0, Math.min(...boxes.map(([, top]) => top)) - roomAcross),
    Math.min(PAGE_UNITS, Math.max(...boxes.map(([, , right]) => right)) + room * 1.5),
    Math.max(...boxes.map(([, , , bottom]) => bottom)) + roomAcross,
  ];
}

/** Shows one chord as it stands on the page, large enough to tell what it says. */
function ChordCloseUp({ chord, pageUrl, isBesideName }: ChordCloseUpProps) {
  const [left, top, right, bottom] = findView(chord);
  const widest = isBesideName ? WIDEST_BESIDE_NAME : WIDEST;
  const scale = Math.min(HEIGHT / (bottom - top), widest / (right - left));

  return (
    <span
      className="relative block shrink-0 overflow-hidden rounded-sm bg-white"
      style={{ width: (right - left) * scale, height: (bottom - top) * scale }}
    >
      <img
        src={pageUrl}
        alt=""
        draggable={false}
        className="absolute h-auto max-w-none"
        style={{ width: PAGE_UNITS * scale, left: -left * scale, top: -top * scale }}
      />
    </span>
  );
}

export { ChordCloseUp };
