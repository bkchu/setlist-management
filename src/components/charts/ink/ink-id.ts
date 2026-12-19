const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Makes the uuid a new stroke is saved under. */
function createInkId(): string {
  // randomUUID only exists on https pages, and a dev server reached from an iPad is plain http.
  if (typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  const bytes = crypto.getRandomValues(new Uint8Array(16));

  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");

  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

/** Says whether a slide's file id names a saved chart file, the only kind ink can attach to; a placeholder such as `temp-<path>` does not. */
function canHoldInk(songFileId: string): boolean {
  return UUID_PATTERN.test(songFileId);
}

export { canHoldInk, createInkId };
