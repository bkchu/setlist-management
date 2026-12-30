import { groupChartsByKey, listCharts } from "@/lib/chords/chart-key";
import { AVAILABLE_KEYS } from "@/types";
import type { Song } from "@/types";

/** Says which keys a song has charts in, or what is missing. */
function ChartSummary({ song }: { song: Song }) {
  const charts = listCharts(song);
  const writtenKeys = groupChartsByKey(song).map(({ key }) => key);
  const chartKeys = AVAILABLE_KEYS.filter((key) => writtenKeys.includes(key));

  if (charts.length === 0) {
    return <span className="text-coral">No chart</span>;
  }

  if (chartKeys.length > 0) {
    return (
      <span className="text-fg-muted">
        {chartKeys.length === 1 ? "Chart" : "Charts"} in {chartKeys.join(", ")}
      </span>
    );
  }

  return (
    <span className="text-fg-muted">
      {charts.some((chart) => chart.reading?.status === "reading")
        ? "Reading chords"
        : "Chart without a key"}
    </span>
  );
}

export { ChartSummary };
