import { Fragment } from "react";
import { Loader2Icon } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { invalidateChartReadings } from "@/api/chart-readings/invalidate";
import { Button } from "@/components/ui/button";
import { useReadCharts } from "@/hooks/use-read-charts";
import type { ChartNotice, NoticeAction } from "@/lib/chords/chart-notice";
import { cn } from "@/lib/utils";
import type { SongFile } from "@/types";

interface ChartNoticeLineProps {
  notice: ChartNotice;
  /** The charts to read when the notice offers that. */
  unread: SongFile[];
  onCheck?: () => void;
  /** Gets the actions only the chart viewer has. */
  onViewerAction?: (action: NoticeAction) => void;
  /** Gives the text its own line when there are two answers, where both beside it would squeeze it. */
  isNarrow?: boolean;
  /** Large enough to read from a music stand. */
  isLarge?: boolean;
  className?: string;
}

/** Shows what a chart needs, worded and answered the same way on every screen. */
function ChartNoticeLine({
  notice,
  unread,
  onCheck,
  onViewerAction,
  isNarrow,
  isLarge,
  className,
}: ChartNoticeLineProps) {
  const queryClient = useQueryClient();
  const readCharts = useReadCharts();
  const { text, alert, actions } = notice;

  const handleAction = (action: NoticeAction) => {
    switch (action.type) {
      case "check": {
        onCheck?.();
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
          "flex min-w-40 flex-1 items-center gap-2 text-fg",
          // The line height comes after the size, which would drop it.
          isLarge ? "text-[1rem]" : "text-body",
          "leading-snug",
          actions.length > 1 && (isNarrow ? "min-w-full" : "max-[559px]:min-w-full"),
        )}
      >
        {notice.wait ? (
          <Loader2Icon
            className="h-3.5 w-3.5 shrink-0 animate-spin text-honey motion-reduce:animate-none"
            strokeWidth={1.75}
          />
        ) : null}
        <span className="min-w-0 flex-1 whitespace-pre-line text-pretty">
          {text.split("\n").map((line, index) => (
            <Fragment key={line}>
              {index > 0 ? "\n" : null}
              {line === alert ? <span className="text-coral">{line}</span> : line}
            </Fragment>
          ))}
        </span>
      </p>
      {actions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {actions.map((action) => (
            <Button
              key={action.label}
              type="button"
              variant="outline"
              className={cn("h-11", "detail" in action && "flex-col gap-0 leading-tight")}
              onClick={() => handleAction(action)}
            >
              {action.label}
              {"detail" in action ? (
                <span className="text-label leading-tight text-fg-muted">{action.detail}</span>
              ) : null}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export { ChartNoticeLine };
