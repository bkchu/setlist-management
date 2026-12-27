import { useState } from "react";
import { useReadingsInProgress } from "@/hooks/use-read-charts";

interface ReadingSweepProps {
  songFileId: string;
}

/** Moves a line down a chart while its chords are being found, about as fast as that takes, without hiding the page; its parent must be positioned and sized to the page. */
function ReadingSweep({ songFileId }: ReadingSweepProps) {
  const [mountedAt] = useState(() => Date.now());
  const startedAt =
    useReadingsInProgress().find((reading) => reading.songFileId === songFileId)?.startedAt ??
    mountedAt;

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        className="reading-sweep absolute inset-x-0 h-0.5"
        // A chart that was already being read when its key was picked starts partway down.
        style={{ animationDelay: `${Math.min(0, startedAt - mountedAt)}ms` }}
      />
    </div>
  );
}

export { ReadingSweep };
