import { INK_COLORS, PEN_SIZES } from "./ink-types";
import type { InkSettings } from "./ink-types";

const SETTINGS_KEY = "chart-ink:settings";
const PEN_SEEN_KEY = "chart-ink:pen-seen";
const FINGER_DRAWS_KEY = "chart-ink:finger-draws";
const PROTOTYPE_PREFIX = "ink-prototype:";
const PROTOTYPE_PEN_SEEN_KEY = "ink-prototype:pen-seen";
const DEFAULT_SETTINGS: InkSettings = {
  tool: "pen",
  color: INK_COLORS[1],
  penSize: PEN_SIZES[1],
};

/** Reads a value this device remembers; Safari throws on storage access in some private modes, which reads as nothing stored. */
function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Remembers a value on this device, or does nothing where storage is unavailable. */
function writeStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // The preference just lasts until the page closes.
  }
}

/** Returns the tool, pen size and color last used on this device, falling back to the defaults for anything missing or no longer offered. */
function readInkSettings(): InkSettings {
  let stored: Partial<InkSettings> = {};

  try {
    stored = JSON.parse(readStored(SETTINGS_KEY) ?? "{}") ?? {};
  } catch {
    stored = {};
  }

  return {
    tool: stored.tool === "highlighter" ? "highlighter" : DEFAULT_SETTINGS.tool,
    color:
      INK_COLORS.find((color) => color === stored.color) ??
      DEFAULT_SETTINGS.color,
    penSize:
      PEN_SIZES.find((size) => size === stored.penSize) ??
      DEFAULT_SETTINGS.penSize,
  };
}

/** Remembers the tool, pen size and color on this device; the eraser is not remembered, so a chart never opens with the pen erasing. */
function saveInkSettings(settings: InkSettings): void {
  const tool =
    settings.tool === "eraser" ? readInkSettings().tool : settings.tool;

  writeStored(SETTINGS_KEY, JSON.stringify({ ...settings, tool }));
}

/** Says whether a pen has ever drawn on this device. */
function hasSeenPen(): boolean {
  return readStored(PEN_SEEN_KEY) === "1";
}

/** Remembers that a pen has drawn on this device. */
function markPenSeen(): void {
  writeStored(PEN_SEEN_KEY, "1");
}

/** Says whether this device, which has a pen, should also draw with a finger. */
function readFingerDraws(): boolean {
  return readStored(FINGER_DRAWS_KEY) === "1";
}

/** Remembers on this device whether a finger draws alongside the pen. */
function saveFingerDraws(isOn: boolean): void {
  writeStored(FINGER_DRAWS_KEY, isOn ? "1" : "0");
}

/** Deletes the ink the prototype kept in this device's storage and carries its pen-seen flag over to the current key. */
function clearPrototypeInk(): void {
  try {
    const keys = Array.from(
      { length: window.localStorage.length },
      (_unused, index) => window.localStorage.key(index),
    ).filter((key): key is string =>
      Boolean(key?.startsWith(PROTOTYPE_PREFIX)),
    );

    if (keys.includes(PROTOTYPE_PEN_SEEN_KEY)) {
      markPenSeen();
    }

    keys.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Without storage there is no prototype ink to delete.
  }
}

export {
  clearPrototypeInk,
  hasSeenPen,
  markPenSeen,
  readFingerDraws,
  readInkSettings,
  saveFingerDraws,
  saveInkSettings,
};
