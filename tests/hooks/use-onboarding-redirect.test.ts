import { describe, expect, it } from "vitest";
import { isPublicPath } from "@/hooks/use-onboarding-redirect";

describe("isPublicPath", () => {
  it.each([
    "/login",
    "/login/link",
    "/onboarding",
    "/reset-password",
    "/join",
    "/join/abc",
    "/invite/abc",
  ])("should let a signed-in user without an organization stay on %s", (pathname) => {
    expect(isPublicPath(pathname)).toBe(true);
  });

  it.each(["/", "/songs", "/settings", "/invitees", "/joiners/abc"])(
    "should send them to onboarding from %s",
    (pathname) => {
      expect(isPublicPath(pathname)).toBe(false);
    },
  );
});
