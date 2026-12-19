import { useRef } from "react";
import type { MouseEvent, PointerEvent } from "react";

const DUPLICATE_CLICK_WINDOW_MS = 600;

/**
 * Makes buttons inside a container fire when an Apple Pencil lifts off them.
 * Safari drops the click when the pencil tip slides a little during a tap, which a hard tip on glass nearly always does.
 */
function usePenTap() {
  const lastPenTap = useRef(0);

  const onPointerUp = (eventArgs: PointerEvent<HTMLElement>) => {
    if (eventArgs.pointerType !== "pen") {
      return;
    }

    const lifted = document.elementFromPoint(eventArgs.clientX, eventArgs.clientY);
    const button = lifted?.closest("button");

    if (button && eventArgs.currentTarget.contains(button) && !button.disabled) {
      lastPenTap.current = Date.now();
      button.click();
    }
  };

  const onClickCapture = (eventArgs: MouseEvent<HTMLElement>) => {
    const isBrowserClick = eventArgs.nativeEvent.isTrusted;

    if (isBrowserClick && Date.now() - lastPenTap.current < DUPLICATE_CLICK_WINDOW_MS) {
      eventArgs.stopPropagation();
      eventArgs.preventDefault();
    }
  };

  return { onPointerUp, onClickCapture, style: { touchAction: "none" as const } };
}

export { usePenTap };
