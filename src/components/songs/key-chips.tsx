import { cn } from "@/lib/utils";
import { AVAILABLE_KEYS } from "@/types";

interface KeyChipsProps {
  selectedKey: string;
  onSelect: (key: string) => void;
  /** How many charts each key holds. A key missing from the map has none. */
  chartCounts: Partial<Record<string, number>>;
  disabled?: boolean;
  /** Turns off single keys, such as those a chart can't be shown in. */
  isKeyDisabled?: (key: string) => boolean;
  className?: string;
}

/** The 14 keys as two rows of seven, with a dot on every key a chart was uploaded in. */
function KeyChips({
  selectedKey,
  onSelect,
  chartCounts,
  disabled,
  isKeyDisabled,
  className,
}: KeyChipsProps) {
  return (
    <div className={cn("grid max-w-md grid-cols-7 gap-1.5", className)}>
      {AVAILABLE_KEYS.map((key) => {
        const chartCount = chartCounts[key] ?? 0;
        const hasChart = chartCount > 0;
        const isSelected = selectedKey === key;
        const chartLabel = chartCount === 1 ? "1 chart" : `${chartCount} charts`;

        return (
          <button
            key={key}
            type="button"
            disabled={disabled || isKeyDisabled?.(key)}
            aria-pressed={isSelected}
            aria-label={hasChart ? `${key}, ${chartLabel}` : key}
            onClick={() => onSelect(key)}
            className={cn(
              "relative inline-flex h-8 items-center justify-center rounded-sm border touch:h-11",
              "font-mono text-label touch:text-body transition-colors duration-fast ease-out-quart",
              "focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey",
              "disabled:pointer-events-none disabled:opacity-40",
              isSelected
                ? "border-honey bg-honey-soft text-honey"
                : hasChart
                  ? "border-hairline-strong text-fg hover:bg-surface-elevated active:bg-surface-elevated"
                  : "border-hairline text-fg-dim hover:bg-surface-elevated hover:text-fg-muted active:bg-surface-elevated",
            )}
          >
            {key}
            {hasChart ? (
              <span
                aria-hidden
                className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-honey"
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Counts the charts filed under each key of a song's keyed files. */
function countChartsByKey(
  keyedFiles: Partial<Record<string, readonly unknown[]>> | undefined,
): Partial<Record<string, number>> {
  const counts: Partial<Record<string, number>> = {};

  for (const [key, files] of Object.entries(keyedFiles ?? {})) {
    counts[key] = files?.length ?? 0;
  }

  return counts;
}

export { KeyChips, countChartsByKey };
