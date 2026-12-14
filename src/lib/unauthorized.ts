type UnauthorizedListener = () => void;

const listeners = new Set<UnauthorizedListener>();

/** Subscribes to server functions rejecting a call as signed out, returning the unsubscribe function. */
function onUnauthorized(listener: UnauthorizedListener): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

/** Tells every subscriber that the server no longer recognizes this browser's session. */
function reportUnauthorized(): void {
  listeners.forEach((listener) => listener());
}

export { onUnauthorized, reportUnauthorized };
