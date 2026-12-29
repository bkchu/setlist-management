import type { ReactNode } from "react";
import { getCapoFret, isSameKey, listCapoShapes } from "@/lib/chords/chord";
import { cn } from "@/lib/utils";

interface CapoPickerProps {
  /** The key the song sounds in, whatever the capo. */
  teamKey: string;
  /** The key of the chords this person reads; empty while the page is in neither the team's key nor the picked shapes. */
  shownKey: string;
  /** Gets no key for playing without a capo. */
  onPick: (shapeKey: string | undefined) => void;
  /** Something else that only changes this person's chart. */
  action?: ReactNode;
  /** What the picked capo means. */
  children?: ReactNode;
}

/** Offers the capos that turn open shapes into the song's key. */
function CapoPicker({ teamKey, shownKey, onPick, action, children }: CapoPickerProps) {
  const isTeamKey = isSameKey(shownKey, teamKey);
  const shapes = listCapoShapes(teamKey);
  const ownFret = getCapoFret(teamKey, shownKey);
  const isListed = shapes.some(({ key }) => isSameKey(key, shownKey));
  // Someone may have picked shapes that are not open ones, and those have to show as picked too.
  const options =
    ownFret && !isListed
      ? [...shapes, { key: shownKey, fret: ownFret }].sort((first, second) => first.fret - second.fret)
      : shapes;

  return (
    <div className="flex flex-col gap-2 border-t border-hairline pt-3">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-body leading-snug text-fg">Your capo</p>
          <p className="text-label text-fg-muted">Only your chart changes</p>
        </div>
        {action}
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Your capo">
        {[{ key: undefined, fret: 0 }, ...options].map(({ key, fret }) => {
          const isPicked = key ? isSameKey(key, shownKey) : isTeamKey;

          return (
            <button
              key={fret}
              type="button"
              aria-pressed={isPicked}
              onClick={() => onPick(key)}
              className={cn(
                "flex min-h-[52px] min-w-[76px] flex-1 flex-col items-center justify-center rounded-md border px-1.5 transition-colors duration-fast ease-out-quart focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey",
                isPicked
                  ? "border-honey bg-honey-soft text-honey"
                  : "border-hairline text-fg hover:border-hairline-strong hover:bg-surface-elevated",
              )}
            >
              <span className="whitespace-nowrap text-title leading-tight">
                {key ? `Capo ${fret}` : "No capo"}
              </span>
              {key ? (
                <span
                  className={cn(
                    "whitespace-nowrap text-label leading-tight tracking-normal",
                    !isPicked && "text-fg-muted",
                  )}
                >
                  {key} shapes
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {/* Room for two lines, so a pick moves nothing. */}
      <div className="min-h-10">{children}</div>
    </div>
  );
}

export { CapoPicker };
