type InkTool = "pen" | "highlighter" | "eraser";

/** One point in page units, where the page is 1000 units wide, plus pen pressure from 0 to 1. */
type InkPoint = [x: number, y: number, pressure: number];

interface InkStroke {
  id: string;
  tool: Exclude<InkTool, "eraser">;
  color: string;
  size: number;
  opacity: number;
  hasPressure: boolean;
  points: InkPoint[];
  /** Set for ink that belongs to one setlist; missing for ink that stays on the chart. */
  setlistId?: string;
}

/** A stroke as it is saved: which chart file and page it sits on, with `setlistId` naming its layer. */
interface ChartInkStroke extends InkStroke {
  songFileId: string;
  /** 1-based; an image chart is page 1. */
  page: number;
  /** When it was drawn, in epoch milliseconds; strokes stack in this order on every device. */
  drawnAt?: number;
}

/** One pending change to saved ink. A put is a full upsert, so sending any operation twice ends in the same rows. */
type InkOperation = { kind: "put"; stroke: ChartInkStroke } | { kind: "remove"; strokeId: string };

/** One page of one chart file. */
interface InkPageRef {
  songFileId: string;
  page: number;
}

type InkSyncStatus = "saved" | "saving" | "unsaved";

interface InkSettings {
  tool: InkTool;
  color: string;
  penSize: number;
}

const PAGE_UNITS = 1000;
const PEN_SIZES = [2.4, 4.5, 8] as const;
const HIGHLIGHTER_SIZE = 24;
const HIGHLIGHTER_OPACITY = 0.35;
const INK_COLORS = ["#111111", "#d92d20", "#1d4ed8", "#15803d", "#facc15"] as const;

export { HIGHLIGHTER_OPACITY, HIGHLIGHTER_SIZE, INK_COLORS, PAGE_UNITS, PEN_SIZES };
export type {
  ChartInkStroke,
  InkOperation,
  InkPageRef,
  InkPoint,
  InkSettings,
  InkStroke,
  InkSyncStatus,
  InkTool,
};
