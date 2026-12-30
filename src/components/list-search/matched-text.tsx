import type { ReactNode } from "react";
import { splitByMatch } from "@/lib/text-search";

/** Text with the letters that match the search kept bright and the rest dimmed; plain when none match. */
function MatchedText({ text, query }: { text: string; query: string }): ReactNode {
  const parts = splitByMatch(text, query);

  if (!parts.some((part) => part.isMatch)) {
    return text;
  }

  return parts.map((part, index) => (
    <span key={index} className={part.isMatch ? "text-fg" : "text-fg-muted"}>
      {part.text}
    </span>
  ));
}

export { MatchedText };
