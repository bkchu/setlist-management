import { AVAILABLE_KEYS } from "@/types";
import type { MusicalKey } from "@/types";
import { pluralize } from "@/lib/pluralize";
import { getCapoFret, getKeySemitone, isSameKey } from "./chord";

const KEYS_UPWARD: MusicalKey[] = [
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "F#",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
];

/** Lists one key per pitch going up from C, spelled the way the given keys spell it; the first given key wins. */
function listPitches(spelledAs: Array<string | undefined>): MusicalKey[] {
  return KEYS_UPWARD.map((key) => {
    const spelled = spelledAs.find((other) => other && isSameKey(other, key));

    return AVAILABLE_KEYS.find((label) => label === spelled) ?? key;
  });
}

/** Returns the key a number of half steps away, up or down. */
function stepKey(key: string, halfSteps: number): MusicalKey {
  const semitone = getKeySemitone(key) ?? 0;

  return KEYS_UPWARD[(semitone + halfSteps + KEYS_UPWARD.length) % KEYS_UPWARD.length];
}

/** Returns the other name of a key that charts are written in under two names, such as Gb for F#. */
function getOtherSpelling(key: string): MusicalKey | undefined {
  return AVAILABLE_KEYS.find((label) => label !== key && isSameKey(label, key));
}

/** Counts the half steps from one key to another the shorter way around: above 0 is up, below 0 is down. */
function countHalfSteps(from: string, to: string): number {
  const half = KEYS_UPWARD.length / 2;
  const distance =
    ((getKeySemitone(to) ?? 0) - (getKeySemitone(from) ?? 0) + KEYS_UPWARD.length) %
    KEYS_UPWARD.length;

  return distance > half ? distance - KEYS_UPWARD.length : distance;
}

/** Says how far a key is from the one a chart was uploaded in. */
function describeDistance(originalKey: string | undefined, key: string): string {
  if (!originalKey) {
    return "";
  }

  const distance = countHalfSteps(originalKey, key);

  if (distance === 0) {
    return "The key the chart is written in.";
  }

  return `${pluralize(Math.abs(distance), "half step")} ${distance > 0 ? "up" : "down"} from ${originalKey}.`;
}

/** Says how far a previewed key is from the original, and how a guitarist gets there from the page as it is. */
function describePreview(originalKey: string | undefined, key: string): string {
  const distance = describeDistance(originalKey, key);
  const isUp = Boolean(originalKey) && countHalfSteps(originalKey ?? "", key) > 0;
  const fret = originalKey && isUp ? getCapoFret(key, originalKey) : undefined;

  return fret ? `${distance.slice(0, -1)}, or play ${originalKey} with capo ${fret}.` : distance;
}

export { countHalfSteps, describeDistance, describePreview, getOtherSpelling, listPitches, stepKey };
