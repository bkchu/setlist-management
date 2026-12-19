const chartInkKeys = {
  all: ["chart-ink"] as const,
  summary: (songFileId: string) => [...chartInkKeys.all, "summary", songFileId] as const,
  filesWithLastingInk: (songFileIds: string[]) =>
    [...chartInkKeys.all, "files-with-lasting-ink", songFileIds] as const,
  setInkOnOtherCharts: (setlistId: string, songFileIds: string[]) =>
    [...chartInkKeys.all, "set-ink-on-other-charts", setlistId, songFileIds] as const,
};

export { chartInkKeys };
