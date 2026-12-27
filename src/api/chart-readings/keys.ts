const chartReadingKeys = {
  all: ["chart-readings"] as const,
  lists: () => [...chartReadingKeys.all, "list"] as const,
  list: (songFileIds: string[]) => [...chartReadingKeys.lists(), songFileIds] as const,
};

const editChordsMutationKey = ["chart-readings", "edit-chords"];

export { chartReadingKeys, editChordsMutationKey };
