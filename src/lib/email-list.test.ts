import { describe, expect, it } from "vitest";
import { parseEmailList } from "./email-list";

describe("parseEmailList", () => {
  it("should split addresses on commas, semicolons, spaces and new lines", () => {
    expect(
      parseEmailList("amy@example.com, ben@example.com;cy@example.com\n dee@example.com"),
    ).toEqual(["amy@example.com", "ben@example.com", "cy@example.com", "dee@example.com"]);
  });

  it("should return nothing for a box that holds only separators", () => {
    expect(parseEmailList(" ,\n ")).toEqual([]);
  });
});
