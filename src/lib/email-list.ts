/** Splits what someone typed or pasted into an invite box into addresses; commas, semicolons, spaces and new lines all separate them. */
function parseEmailList(text: string): string[] {
  return text.split(/[\s,;]+/).filter(Boolean);
}

export { parseEmailList };
