import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

interface NoMatchRowProps {
  query: string;
  /** What the list holds, in the singular, such as "song". */
  noun: string;
  closestCount: number;
  onAdd: () => void;
}

/** Says that nothing matches the search and offers to add what was typed. */
function NoMatchRow({ query, noun, closestCount, onAdd }: NoMatchRowProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-hairline px-2 py-4">
      <p className="min-w-0 text-body text-fg-muted wrap-break-word">
        No {noun} matches <span className="text-fg">{query}</span>.
        {closestCount === 1 ? " This one comes close." : ""}
        {closestCount > 1 ? " These come close." : ""}
      </p>
      <Button variant="outline" onClick={onAdd}>
        <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
        Add as a new {noun}
      </Button>
    </div>
  );
}

export { NoMatchRow };
