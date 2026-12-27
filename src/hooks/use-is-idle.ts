import { useEffect, useRef, useState } from "react";

const LIFTS = ["pointerup", "pointercancel"] as const;
// A tap ends with a click a moment after the finger lifts.
const TAP_LASTS_MS = 350;
// A finger that moves farther than this turns the page or scrolls it.
const TAP_REACH = 10;
// A page turner's pedal sends these.
const PAGE_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown"];

type IdleOptions = {
  /** Starts the wait over when it changes. */
  resetKey?: string;
};

/** Tells whether nobody has tapped the screen or pressed a key for a while. Turning a page or scrolling is part of playing and wakes nothing; a tap does so only once it is over, or the button that comes back would get pressed by it. */
function useIsIdle(isEnabled: boolean, idleAfterMs: number, { resetKey }: IdleOptions = {}): boolean {
  const [isIdle, setIsIdle] = useState(false);
  const isIdleRef = useRef(false);

  isIdleRef.current = isIdle;

  useEffect(() => {
    setIsIdle(false);

    if (!isEnabled) {
      return undefined;
    }

    let downAt: { left: number; top: number } | undefined;
    let hasManyFingers = false;
    const fingers = new Set<number>();
    let timer = window.setTimeout(() => setIsIdle(true), idleAfterMs);
    const wait = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIsIdle(true), idleAfterMs);
    };
    const wake = () => {
      setIsIdle(false);
      wait();
    };
    const handleDown = (eventArgs: PointerEvent) => {
      if (eventArgs.isPrimary) {
        fingers.clear();
      }

      hasManyFingers = fingers.size > 0;
      fingers.add(eventArgs.pointerId);
      downAt = { left: eventArgs.clientX, top: eventArgs.clientY };
      window.clearTimeout(timer);
    };
    const handleHover = () => {
      if (fingers.size === 0) {
        wake();
      }
    };
    const handleKey = ({ key }: KeyboardEvent) => {
      if (!PAGE_KEYS.includes(key) || !isIdleRef.current) {
        wake();
      }
    };
    const handleLift = (eventArgs: PointerEvent) => {
      fingers.delete(eventArgs.pointerId);

      // The fingers of a pinch lift one after another.
      if (fingers.size > 0) {
        return;
      }

      const distance = downAt
        ? Math.hypot(eventArgs.clientX - downAt.left, eventArgs.clientY - downAt.top)
        : 0;
      // The browser cancels a touch when it starts to scroll with it.
      const isTap =
        eventArgs.type === "pointerup" && !hasManyFingers && distance <= TAP_REACH;

      hasManyFingers = false;
      downAt = undefined;
      window.clearTimeout(timer);

      if (!isIdleRef.current) {
        wait();
      } else if (isTap) {
        timer = window.setTimeout(wake, TAP_LASTS_MS);
      }
    };
    // Buttons over the chart keep some touches to themselves, so listen before they do.
    const options = { capture: true };

    window.addEventListener("pointerdown", handleDown, options);
    window.addEventListener("pointermove", handleHover, options);
    window.addEventListener("keydown", handleKey, options);
    LIFTS.forEach((name) => window.addEventListener(name, handleLift, options));

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", handleDown, options);
      window.removeEventListener("pointermove", handleHover, options);
      window.removeEventListener("keydown", handleKey, options);
      LIFTS.forEach((name) => window.removeEventListener(name, handleLift, options));
    };
  }, [isEnabled, idleAfterMs, resetKey]);

  return isIdle;
}

export { useIsIdle };
