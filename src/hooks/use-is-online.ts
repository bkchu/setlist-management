import { useSyncExternalStore } from "react";
import { onlineManager } from "@tanstack/react-query";

/** Tells whether the device has a connection, as far as the browser knows. */
function useIsOnline(): boolean {
  return useSyncExternalStore(
    (onChange) => onlineManager.subscribe(onChange),
    () => onlineManager.isOnline(),
    () => true,
  );
}

export { useIsOnline };
