import { AVAILABLE_KEYS } from "@/types";
import type { MusicalKey } from "@/types";
import { isSameKey } from "./chord";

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

/** Returns the other name of a key that charts are written in under two names, such as Gb for F#. */
function getOtherSpelling(key: string): MusicalKey | undefined {
  return AVAILABLE_KEYS.find((label) => label !== key && isSameKey(label, key));
}

export { getOtherSpelling, listPitches };
