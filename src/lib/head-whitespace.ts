/** Removes whitespace-only text from the document head, which React 18 cannot hydrate past. */
function removeHeadWhitespace(head: HTMLHeadElement): void {
  for (const node of Array.from(head.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim() === "") {
      node.remove();
    }
  }
}

export { removeHeadWhitespace };
