import { useState } from "react";
import { ShareIcon, XIcon } from "lucide-react";
import { canOfferHomeScreen } from "./home-screen-offer";

const DISMISSED_KEY = "home-screen-hint:dismissed";

/** Reads this device and its storage to decide whether the hint should show; Safari throws on storage access in some private modes, which reads as not dismissed. */
function shouldOfferHere(): boolean {
  let isDismissed = false;

  try {
    isDismissed = window.localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    isDismissed = false;
  }

  const isStandalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia?.("(display-mode: standalone)").matches === true;

  return (
    !isDismissed &&
    canOfferHomeScreen({
      userAgent: navigator.userAgent,
      maxTouchPoints: navigator.maxTouchPoints,
      isStandalone,
    })
  );
}

/** Offers, once per device, the steps that put the site on the Home Screen, where charts get the whole screen with no Safari bar. */
function HomeScreenHint() {
  const [isOffered, setIsOffered] = useState(shouldOfferHere);
  const [isExplained, setIsExplained] = useState(false);

  if (!isOffered) {
    return null;
  }

  const dismiss = () => {
    setIsOffered(false);

    try {
      window.localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // Without storage the hint comes back on the next visit.
    }
  };

  return (
    <div
      role="note"
      className={`flex items-center gap-1 border border-hairline bg-surface-overlay pl-3 text-label text-fg-muted shadow-ambient-low ${
        isExplained ? "rounded-xl py-1" : "rounded-full"
      }`}
    >
      {isExplained ? (
        <p className="min-w-0 py-1 leading-5">
          In Safari, tap Share{" "}
          <ShareIcon
            aria-hidden
            className="inline h-3.5 w-3.5 align-[-2px]"
            strokeWidth={1.75}
          />{" "}
          then View More, then Add to Home Screen. You&apos;ll sign in once more
          there.
        </p>
      ) : (
        <>
          <p className="min-w-0 truncate">Add to Home Screen for full screen</p>
          <button
            type="button"
            onClick={() => setIsExplained(true)}
            className="inline-flex h-9 shrink-0 items-center rounded-full px-2 font-medium text-honey transition-transform duration-fast ease-out-quart active:scale-[0.96]"
          >
            How
          </button>
        </>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        onClick={dismiss}
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-fg-muted transition-transform duration-fast ease-out-quart active:scale-[0.96]"
      >
        <XIcon className="h-4 w-4" strokeWidth={1.75} />
      </button>
    </div>
  );
}

export { HomeScreenHint };
