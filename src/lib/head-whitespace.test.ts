import { describe, it, expect } from "vitest";
import { removeHeadWhitespace } from "./head-whitespace";

function buildHead(html: string): HTMLHeadElement {
  const parsed = new DOMParser().parseFromString(
    `<!DOCTYPE html><html><head>${html}</head><body></body></html>`,
    "text/html",
  );

  return parsed.head;
}

describe("removeHeadWhitespace", () => {
  it("should remove the newline Netlify adds before its comment", () => {
    const head = buildHead(
      '<title>App</title><meta charset="UTF-8"/>\n<!-- hosted on Netlify --><meta name="robots" content="index"/>',
    );

    removeHeadWhitespace(head);

    expect(Array.from(head.childNodes).map((node) => node.nodeName)).toEqual([
      "TITLE",
      "META",
      "#comment",
      "META",
    ]);
  });

  it("should leave a head with no stray text as it is", () => {
    const head = buildHead('<title>App</title><meta charset="UTF-8"/>');

    removeHeadWhitespace(head);

    expect(head.innerHTML).toBe('<title>App</title><meta charset="UTF-8">');
  });

  it("should keep text inside elements", () => {
    const head = buildHead(
      "<title>  The Sunday Setlist  </title>\n  <style> body { margin: 0 } </style>",
    );

    removeHeadWhitespace(head);

    expect(head.querySelector("title")?.textContent).toBe("  The Sunday Setlist  ");
    expect(head.querySelector("style")?.textContent).toBe(" body { margin: 0 } ");
    expect(head.childNodes).toHaveLength(2);
  });
});
