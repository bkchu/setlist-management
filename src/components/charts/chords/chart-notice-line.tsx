import { useState } from "react";
import { Loader2Icon } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { invalidateChartReadings } from "@/api/chart-readings/invalidate";
import { useSetChartKey } from "@/api/chart-readings/put";
import { Button } from "@/components/ui/button";
import { useReadCharts } from "@/hooks/use-read-charts";
import type { ChartNotice, NoticeAction } from "@/lib/chords/chart-notice";
import { cn } from "@/lib/utils";
import type { SongFile } from "@/types";

type KeyAction = Extract<NoticeAction, { type: "set-key" }>;

interface ChartNoticeLineProps {
  notice: ChartNotice;
  /** The chart the notice is about. */
  chart: Pick<SongFile, "id">;
  /** The charts to read when the notice offers that. */
  unread: SongFile[];
  onCheck: () => void;
  /** Asks which key the page is in, out of all of them. */
  onPickPageKey: () => void;
  /** Gets the actions only the chart viewer has. */
  onViewerAction?: (action: NoticeAction) => void;
  /** Gives the text its own line when there are two answers, where both beside it would squeeze it. */
  isNarrow?: boolean;
  className?: string;
}

/** Shows what a chart needs, worded and answered the same way on every screen. */
function ChartNoticeLine({
  notice,
  chart,
  unread,
  onCheck,
  onPickPageKey,
  onViewerAction,
  isNarrow,
  className,
}: ChartNoticeLineProps) {
  const queryClient = useQueryClient();
  const readCharts = useReadCharts();
  const { mutate: saveKey, isPending } = useSetChartKey();
  const [doubted, setDoubted] = useState<{ question: string; action: KeyAction }>();
  const question = `${chart.id} ${notice.text}`;
  // A second look belongs to the question it was asked about.
  const doubtedAction = doubted?.question === question ? doubted.action : undefined;
  const text = doubtedAction?.doubt?.text ?? notice.text;
  const actions = doubtedAction?.doubt
    ? [
        ...notice.actions.filter((action) => action.type === "set-key" && action.isLikely),
        {
          ...doubtedAction,
          label: doubtedAction.doubt.confirmLabel,
          doubt: undefined,
          isOverruling: true,
        },
      ]
    : notice.actions;

  const handleAction = (action: NoticeAction) => {
    switch (action.type) {
      case "check": {
        onCheck();
        break;
      }
      case "read": {
        readCharts(unread);
        break;
      }
      case "load": {
        void invalidateChartReadings(queryClient);
        break;
      }
      case "set-key": {
        if (action.doubt) {
          setDoubted({ question, action });
          break;
        }

        saveKey(
          {
            songFileId: chart.id,
            musicalKey: action.key,
            isOverruling: action.isOverruling,
          },
          { onError: () => toast.error("Couldn't save the key. Try again.") },
        );
        break;
      }
      case "pick-page-key": {
        onPickPageKey();
        break;
      }
      default: {
        onViewerAction?.(action);
      }
    }
  };

  return (
    <div
      className={cn(
        "flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2",
        className,
      )}
    >
      {/* Read out once; the seconds on screen would interrupt a screen reader every time they change. */}
      {notice.wait ? (
        <span role="status" className="sr-only">
          {notice.wait.text}
        </span>
      ) : null}
      <p
        role={notice.wait ? undefined : "status"}
        className={cn(
          "flex min-w-40 flex-1 items-center gap-2 text-body leading-snug text-fg",
          isNarrow && actions.length > 1 && "min-w-full",
        )}
      >
        {notice.wait ? (
          <Loader2Icon
            className="h-3.5 w-3.5 shrink-0 animate-spin text-honey motion-reduce:animate-none"
            strokeWidth={1.75}
          />
        ) : null}
        {text}
      </p>
      {actions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {actions.map((action) => (
            <Button
              key={action.label}
              type="button"
              variant={action.type === "set-key" && action.isLikely ? "default" : "outline"}
              className="h-11"
              disabled={isPending}
              onClick={() => handleAction(action)}
            >
              {action.label}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export { ChartNoticeLine };
