/** Returns the message of a thrown value for showing to the person, or `fallback` when it is not an Error. */
function getErrorMessage(error: unknown, fallback = "Something went wrong"): string {
  return error instanceof Error ? error.message : fallback;
}

export { getErrorMessage };
