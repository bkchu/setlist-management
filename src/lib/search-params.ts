import { parseSearchWith, stringifySearchWith } from "@tanstack/react-router";

// The router's default JSON parsing turns a value such as "12E45678" into a number, which would corrupt a token, so values stay raw strings.
const parseSearch = parseSearchWith((value) => value);
const stringifySearch = stringifySearchWith(JSON.stringify);

/**
 * Reads one query param the way `URLSearchParams.get` does: first value wins, always a string.
 */
function toSearchString(value: unknown): string | undefined {
  const firstValue: unknown = Array.isArray(value) ? value[0] : value;

  if (typeof firstValue === "string") {
    return firstValue;
  }

  if (typeof firstValue === "number" || typeof firstValue === "boolean") {
    return String(firstValue);
  }

  return undefined;
}

export { parseSearch, stringifySearch, toSearchString };
