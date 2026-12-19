import { useEffect, useState } from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  EraserIcon,
  EyeIcon,
  EyeOffIcon,
  HandIcon,
  HighlighterIcon,
  MoreHorizontalIcon,
  PenLineIcon,
  PinIcon,
  Redo2Icon,
  Trash2Icon,
  Undo2Icon,
  XIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { INK_COLORS, PEN_SIZES } from "./ink-types";
import type { InkSettings, InkTool } from "./ink-types";

interface InkToolbarProps {
  settings: InkSettings;
  onSettingsChange: (settings: InkSettings) => void;
  isHidden: boolean;
  onToggleHidden: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  /** Present when the page has ink for this setlist that could stay on the chart. */
  onKeepOnChart?: () => void;
  /** Present when the chart was opened from a setlist, so ink can be for that one set or for every time. */
  scope?: { isLasting: boolean; onChange: (isLasting: boolean) => void };
  /** Present on a device that has a pen, where a finger turns pages unless this is switched on. */
  fingerDrawing?: { isOn: boolean; onToggle: () => void };
  /** Changes whenever a stroke lands, so an open tray gets out of the way of the drawing. */
  collapseKey: number;
  onClose: () => void;
  /** Present when a finger is drawing, since swiping between pages is off then. */
  pager?: { label: string; onPrevious: () => void; onNext: () => void };
}

type Tray = "style" | "more" | null;

const TOOLS: Array<{ tool: InkTool; label: string; Icon: typeof PenLineIcon }> =
  [
    { tool: "pen", label: "Pen", Icon: PenLineIcon },
    { tool: "highlighter", label: "Highlighter", Icon: HighlighterIcon },
    { tool: "eraser", label: "Eraser", Icon: EraserIcon },
  ];
const SIZE_LABELS = ["Fine", "Medium", "Bold"];
const SLOT =
  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-fg-muted transition-[color,background-color,transform,opacity] duration-fast ease-out-quart active:scale-[0.96] disabled:opacity-30 mouse:hover:text-fg";
const ACTIVE = "bg-surface-elevated text-honey";
const DIVIDER = "mx-0.5 h-6 w-px shrink-0 bg-hairline";
const PANEL =
  "rounded-xl border border-hairline bg-surface-overlay shadow-ambient-modal";
const MENU_ITEM =
  "flex h-11 w-full items-center gap-2.5 rounded-md px-3 text-left text-body text-fg transition-colors duration-fast ease-out-quart active:bg-surface-elevated mouse:hover:bg-surface-elevated";

/** Drawing controls for the chart viewer: one fixed row of slots, with size, color and page actions in a tray above it so the row never reflows. */
function InkToolbar({
  settings,
  onSettingsChange,
  isHidden,
  onToggleHidden,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onClear,
  onKeepOnChart,
  scope,
  fingerDrawing,
  collapseKey,
  onClose,
  pager,
}: InkToolbarProps) {
  const [tray, setTray] = useState<Tray>(null);
  const hasStyle = settings.tool !== "eraser";
  const swatchSize =
    settings.tool === "pen"
      ? 10 +
        PEN_SIZES.indexOf(settings.penSize as (typeof PEN_SIZES)[number]) * 5
      : 20;

  useEffect(() => {
    setTray(null);
  }, [collapseKey]);

  const selectTool = (tool: InkTool) => {
    const isSameTool = settings.tool === tool;

    onSettingsChange({ ...settings, tool });
    // A second tap on the tool in hand opens its sizes and colors, the way Apple's markup tools do.
    setTray(
      isSameTool && tool !== "eraser" && tray !== "style" ? "style" : null,
    );
  };

  const runAndClose = (action: () => void) => () => {
    action();
    setTray(null);
  };

  return (
    <div className="relative w-fit">
      {tray === "style" && hasStyle ? (
        <div
          className={cn(
            PANEL,
            "absolute inset-x-0 bottom-full mb-2 flex items-center justify-center gap-0.5 p-1 animate-in fade-in-0 slide-in-from-bottom-1 duration-150",
          )}
        >
          {settings.tool === "pen" ? (
            <>
              {PEN_SIZES.map((size, index) => (
                <button
                  key={size}
                  type="button"
                  aria-label={SIZE_LABELS[index]}
                  aria-pressed={settings.penSize === size}
                  className={cn(
                    SLOT,
                    "h-10 w-9",
                    settings.penSize === size && ACTIVE,
                  )}
                  onClick={() =>
                    onSettingsChange({ ...settings, penSize: size })
                  }
                >
                  <span
                    className="rounded-full bg-current"
                    style={{ width: 5 + index * 4, height: 5 + index * 4 }}
                  />
                </button>
              ))}
              <span className={DIVIDER} />
            </>
          ) : null}
          {INK_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`Color ${color}`}
              aria-pressed={settings.color === color}
              className={cn(SLOT, "h-10 w-9")}
              onClick={() => onSettingsChange({ ...settings, color })}
            >
              <span
                className={cn(
                  "h-5 w-5 rounded-full border border-white/40",
                  settings.color === color &&
                    "ring-2 ring-honey ring-offset-2 ring-offset-surface-overlay",
                )}
                style={{ background: color }}
              />
            </button>
          ))}
        </div>
      ) : null}

      {tray === "more" ? (
        <div
          className={cn(
            PANEL,
            "absolute bottom-full right-0 mb-2 w-72 p-1 animate-in fade-in-0 slide-in-from-bottom-1 duration-150",
          )}
        >
          {onKeepOnChart ? (
            <button
              type="button"
              className={MENU_ITEM}
              onClick={runAndClose(onKeepOnChart)}
            >
              <PinIcon className="h-4 w-4 text-fg-muted" strokeWidth={1.75} />
              Keep this page's markings every time
            </button>
          ) : null}
          {fingerDrawing ? (
            <button
              type="button"
              className={MENU_ITEM}
              onClick={runAndClose(fingerDrawing.onToggle)}
            >
              {fingerDrawing.isOn ? (
                <PenLineIcon
                  className="h-4 w-4 text-fg-muted"
                  strokeWidth={1.75}
                />
              ) : (
                <HandIcon
                  className="h-4 w-4 text-fg-muted"
                  strokeWidth={1.75}
                />
              )}
              {fingerDrawing.isOn
                ? "Draw with Pencil only"
                : "Draw with a finger too"}
            </button>
          ) : null}
          <button
            type="button"
            className={MENU_ITEM}
            onClick={runAndClose(onToggleHidden)}
          >
            {isHidden ? (
              <EyeIcon className="h-4 w-4 text-fg-muted" strokeWidth={1.75} />
            ) : (
              <EyeOffIcon
                className="h-4 w-4 text-fg-muted"
                strokeWidth={1.75}
              />
            )}
            {isHidden ? "Show markings" : "Hide markings"}
          </button>
          <button
            type="button"
            className={cn(MENU_ITEM, "text-coral")}
            onClick={runAndClose(onClear)}
          >
            <Trash2Icon className="h-4 w-4" strokeWidth={1.75} />
            Clear markings on this page
          </button>
        </div>
      ) : null}

      {tray ? null : (
        <div className="absolute bottom-full left-1/2 mb-2 flex -translate-x-1/2 items-center gap-1.5">
          {scope ? (
            <div
              role="group"
              aria-label="When these markings show"
              className="flex h-9 items-center rounded-full border border-hairline bg-surface-overlay p-0.5 shadow-ambient-low"
            >
              {[false, true].map((isLasting) => (
                <button
                  key={String(isLasting)}
                  type="button"
                  aria-pressed={scope.isLasting === isLasting}
                  onClick={() => scope.onChange(isLasting)}
                  className={cn(
                    "h-8 whitespace-nowrap rounded-full px-3 text-label transition-colors duration-fast ease-out-quart",
                    scope.isLasting === isLasting
                      ? isLasting
                        ? "bg-honey font-medium text-surface-base"
                        : "bg-fg font-medium text-surface-base"
                      : "text-fg-muted",
                  )}
                >
                  {isLasting ? "Every time" : "Current set"}
                </button>
              ))}
            </div>
          ) : null}
          {pager ? (
            <div className="flex h-9 items-center rounded-full border border-hairline bg-surface-overlay shadow-ambient-low">
              <button
                type="button"
                aria-label="Previous page"
                className={cn(SLOT, "h-9 w-9 rounded-full")}
                onClick={pager.onPrevious}
              >
                <ChevronLeftIcon className="h-4 w-4" strokeWidth={1.75} />
              </button>
              <span className="whitespace-nowrap font-mono text-label tabular-nums text-fg-muted">
                {pager.label}
              </span>
              <button
                type="button"
                aria-label="Next page"
                className={cn(SLOT, "h-9 w-9 rounded-full")}
                onClick={pager.onNext}
              >
                <ChevronRightIcon className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          ) : null}
        </div>
      )}

      {tray ? null : (
        <button
          type="button"
          aria-label="Close markup tools"
          onClick={onClose}
          className="absolute -right-2.5 -top-2.5 z-10 inline-flex h-7 w-7 items-center justify-center rounded-full border border-hairline bg-surface-elevated text-fg-muted shadow-ambient-low transition-transform duration-fast ease-out-quart before:absolute before:-inset-2 before:content-[''] active:scale-[0.96]"
        >
          <XIcon className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      )}

      <div className={cn(PANEL, "flex items-center gap-0.5 p-1")}>
        {TOOLS.map(({ tool, label, Icon }) => (
          <button
            key={tool}
            type="button"
            aria-label={label}
            aria-pressed={settings.tool === tool}
            className={cn(SLOT, settings.tool === tool && ACTIVE)}
            onClick={() => selectTool(tool)}
          >
            <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        ))}
        <span className={DIVIDER} />
        <button
          type="button"
          aria-label="Size and color"
          aria-expanded={tray === "style"}
          className={cn(SLOT, tray === "style" && "bg-surface-elevated")}
          disabled={!hasStyle}
          onClick={() => setTray(tray === "style" ? null : "style")}
        >
          <span
            className="rounded-full border border-white/40"
            style={{
              width: swatchSize,
              height: swatchSize,
              background: settings.color,
            }}
          />
        </button>
        <span className={DIVIDER} />
        <button
          type="button"
          aria-label="Undo"
          className={SLOT}
          disabled={!canUndo}
          onClick={onUndo}
        >
          <Undo2Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          aria-label="Redo"
          className={SLOT}
          disabled={!canRedo}
          onClick={onRedo}
        >
          <Redo2Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          aria-label="More"
          aria-expanded={tray === "more"}
          className={cn(SLOT, (tray === "more" || isHidden) && ACTIVE)}
          onClick={() => setTray(tray === "more" ? null : "more")}
        >
          <MoreHorizontalIcon
            className="h-[18px] w-[18px]"
            strokeWidth={1.75}
          />
        </button>
      </div>
    </div>
  );
}

export { InkToolbar };
