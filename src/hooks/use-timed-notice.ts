import { useEffect, useRef, useState } from "react";
import { useIsOnline } from "@/hooks/use-is-online";
import { useReadingsInProgress } from "@/hooks/use-read-charts";
import type { ChartNotice } from "@/lib/chords/chart-notice";

const USUAL_SECONDS = 25;
const STEP_SECONDS = 3;
const SLOW_AFTER_SECONDS = 35;

/** Words how much longer a wait takes, in steps large enough to read. */
function describeWait(wait: NonNullable<ChartNotice["wait"]>, secondsPassed: number): string {
  if (secondsPassed >= SLOW_AFTER_SECONDS) {
    return wait.slowText;
  }

  return secondsPassed < USUAL_SECONDS
    ? `${wait.text}, about ${USUAL_SECONDS - secondsPassed} seconds.`
    : `${wait.text}, almost there.`;
}

/** Counts a waiting notice down from when its chart's reading began, and changes what it says once that takes too long or the connection is gone. */
function useTimedNotice(
  notice: ChartNotice | undefined,
  chartId: string | undefined,
): ChartNotice | undefined {
  const [secondsPassed, setSecondsPassed] = useState(0);
  const isOnline = useIsOnline();
  // Another device's reading may have begun earlier; this one only knows since when it waits.
  const startedAt = useReadingsInProgress().find(
    ({ songFileId }) => songFileId === chartId,
  )?.startedAt;
  const beginningsRef = useRef(new Map<string, number>());
  const wait = notice?.wait;
  const waitedFor = wait?.key;

  useEffect(() => {
    if (!waitedFor) {
      return undefined;
    }

    // The device forgets a reading a moment before its chords arrive, and the count must not start over then.
    const waitId = `${chartId} ${waitedFor}`;
    const beganAt = startedAt ?? beginningsRef.current.get(waitId) ?? Date.now();

    beginningsRef.current.set(waitId, beganAt);

    const count = () =>
      setSecondsPassed(
        Math.floor((Date.now() - beganAt) / 1000 / STEP_SECONDS) * STEP_SECONDS,
      );
    const interval = window.setInterval(count, 1000);

    count();

    return () => window.clearInterval(interval);
  }, [waitedFor, chartId, startedAt]);

  if (!notice || !wait) {
    return notice;
  }

  const text = isOnline ? describeWait(wait, secondsPassed) : wait.offlineText;

  return { ...notice, text: [text, wait.meanwhile].filter(Boolean).join("\n") };
}

export { useTimedNotice };
