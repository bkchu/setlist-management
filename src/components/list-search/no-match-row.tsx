import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

interface NoMatchTextProps {
  query: string;
  /** What the list holds, in the singular, such as "song". */
  noun: string;
  closestCount: number;
}

interface NoMatchRowProps extends NoMatchTextProps {
  onAdd: () => void;
}

/** Says that nothing matches the search, and whether the rows under it come close. */
function NoMatchText({ query, noun, closestCount }: NoMatchTextProps) {
  return (
    <p className="min-w-0 text-body text-fg-muted wrap-break-word">
      No {noun} matches <span className="text-fg">{query}</span>.
      {closestCount === 1 ? " This one comes close." : ""}
      {closestCount > 1 ? " These come close." : ""}
    </p>
  );
}

/** Says that nothing matches the search and offers to add what was typed. */
function NoMatchRow({ query, noun, closestCount, onAdd }: NoMatchRowProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-hairline px-2 py-4">
      <NoMatchText query={query} noun={noun} closestCount={closestCount} />
      <Button variant="outline" onClick={onAdd}>
        <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
        Add as a new {noun}
      </Button>
    </div>
  );
}

export { NoMatchRow, NoMatchText };
