import { useState } from "react";
import { Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { useSetChartKey } from "@/api/chart-readings/put";
import { KeyChips } from "@/components/songs/key-chips";
import { Button } from "@/components/ui/button";
import { useReadCharts, useReadingChartIds } from "@/hooks/use-read-charts";
import { isMisfiled, toChartLabel } from "@/lib/chords/chart-key";
import { pluralize } from "@/lib/pluralize";
import { isImage, isPDF } from "@/lib/utils";
import type { SongFile } from "@/types";

interface ChartReadingStatusProps {
  file: SongFile;
  /** Opens the chart's chords to check or fix them. */
  onCheck: () => void;
}

/** Words where a chart stands on the way to being shown in any key. */
function describeStatus(file: SongFile): string {
  const { reading, musicalKey } = file;

  if (isMisfiled(file)) {
    return `Saved as written in ${musicalKey}, but the page looks like ${reading?.key}`;
  }

  switch (reading?.status) {
    case "reading": {
      return "Reading the chords";
    }
    case "ready": {
      return "Can be shown in any key";
    }
    case "review": {
      return reading.needsKeyCheck
        ? `Filed under ${musicalKey}, but the chords look like ${reading.key}`
        : `${pluralize(reading.unsureCount, "chord")} to check before its key can change`;
    }
    case "sheet_music": {
      return "Sheet music, so its key can't be changed";
    }
    case "no_chords": {
      return "No chords found, so its key can't be changed";
    }
    case "failed": {
      return "The chords couldn't be read";
    }
    default: {
      return "Chords not read yet";
    }
  }
}

/** One line under a chart that says whether its key can be changed, with the one thing to do next. */
function ChartReadingStatus({ file, onCheck }: ChartReadingStatusProps) {
  const [isPickingKey, setIsPickingKey] = useState(false);
  const readCharts = useReadCharts();
  const readingIds = useReadingChartIds();
  const { mutate: saveKey, isPending: isSavingKey } = useSetChartKey();
  const status = file.reading?.status;
  const isReading = readingIds.includes(file.id) || status === "reading";
  const pageKey = isMisfiled(file) && file.reading?.key ? toChartLabel(file.reading.key) : null;

  if (!isImage(file.name) && !isPDF(file.name)) {
    return null;
  }

  const handlePickKey = (musicalKey: string) => {
    saveKey(
      { songFileId: file.id, musicalKey },
      {
        onSuccess: () => setIsPickingKey(false),
        onError: () => toast.error("Couldn't save the key"),
      },
    );
  };

  return (
    <div className="flex flex-col gap-2 pb-2 pl-9 pr-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p
          className={`flex items-center gap-1.5 text-label ${
            status === "review" || pageKey ? "text-honey" : "text-fg-muted"
          }`}
        >
          {isReading ? <Loader2Icon className="h-3 w-3 animate-spin" strokeWidth={1.75} /> : null}
          {isReading ? "Reading the chords" : describeStatus(file)}
        </p>
        <div className="flex items-center gap-1.5">
          {!file.musicalKey && !isReading ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={isPickingKey}
              onClick={() => setIsPickingKey((isOpen) => !isOpen)}
            >
              Set key
            </Button>
          ) : null}
          {!isReading && (!status || status === "failed") ? (
            <Button type="button" variant="outline" size="sm" onClick={() => readCharts([file])}>
              {status === "failed" ? "Try again" : "Read chords"}
            </Button>
          ) : null}
          {pageKey ? (
            <Button
              type="button"
              size="sm"
              disabled={isSavingKey}
              onClick={() => handlePickKey(pageKey)}
            >
              It&apos;s in {pageKey}
            </Button>
          ) : null}
          {status === "review" ? (
            <Button type="button" size="sm" onClick={onCheck}>
              Check
            </Button>
          ) : null}
          {status === "ready" || status === "no_chords" ? (
            <Button type="button" variant="ghost" size="sm" onClick={onCheck}>
              {status === "ready" ? "Fix chords" : "Add chords"}
            </Button>
          ) : null}
        </div>
      </div>
      {isPickingKey && !file.musicalKey ? (
        <div className="flex flex-col gap-1.5">
          <p className="text-label text-fg-muted">Which key is the page written in? This doesn&apos;t change its chords.</p>
          <KeyChips
            selectedKey=""
            onSelect={handlePickKey}
            chartCounts={{}}
            disabled={isSavingKey}
          />
        </div>
      ) : null}
    </div>
  );
}

export { ChartReadingStatus };
