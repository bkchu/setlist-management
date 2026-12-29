import { useEffect, useState } from "react";

/** Holds why a save failed, for a line beside the save button; a toast would lie over that button. */
function useSaveProblem(isVideoOutdated: boolean) {
  const [problem, setProblem] = useState("");

  useEffect(() => {
    // Once a video is picked, the refusal that asked for it is dealt with.
    if (!isVideoOutdated) {
      setProblem("");
    }
  }, [isVideoOutdated]);

  return {
    problem: isVideoOutdated ? "Pick a video above, then save." : problem,
    setProblem,
  };
}

export { useSaveProblem };
