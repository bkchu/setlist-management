import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeScreenHint } from "@/components/charts/home-screen-hint";
import { canOfferHomeScreen } from "@/components/charts/home-screen-offer";

const IPAD_SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1";

describe("canOfferHomeScreen", () => {
  it("should offer in Safari on an iPad, which calls itself a Mac", () => {
    expect(
      canOfferHomeScreen({
        userAgent: IPAD_SAFARI,
        maxTouchPoints: 5,
        isStandalone: false,
      }),
    ).toBe(true);
  });

  it("should offer in Safari on an iPhone", () => {
    expect(
      canOfferHomeScreen({
        userAgent: IPHONE_SAFARI,
        maxTouchPoints: 5,
        isStandalone: false,
      }),
    ).toBe(true);
  });

  it("should not offer on a Mac, which has no touch screen", () => {
    expect(
      canOfferHomeScreen({
        userAgent: IPAD_SAFARI,
        maxTouchPoints: 0,
        isStandalone: false,
      }),
    ).toBe(false);
  });

  it("should not offer once the site runs from the Home Screen", () => {
    expect(
      canOfferHomeScreen({
        userAgent: IPAD_SAFARI,
        maxTouchPoints: 5,
        isStandalone: true,
      }),
    ).toBe(false);
  });

  it("should not offer in another browser on an iPhone, where the steps differ", () => {
    expect(
      canOfferHomeScreen({
        userAgent: IPHONE_CHROME,
        maxTouchPoints: 5,
        isStandalone: false,
      }),
    ).toBe(false);
  });
});

describe("HomeScreenHint", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(IPHONE_SAFARI);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should show the steps when asked how", () => {
    render(<HomeScreenHint />);

    fireEvent.click(screen.getByRole("button", { name: "How" }));

    expect(screen.getByRole("note")).toHaveTextContent(
      "In Safari, tap Share then View More, then Add to Home Screen. You'll sign in once more there.",
    );
  });

  it("should stay gone on this device after it is dismissed", () => {
    const { unmount } = render(<HomeScreenHint />);

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("note")).not.toBeInTheDocument();

    unmount();
    render(<HomeScreenHint />);

    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("should not show outside Safari on an iPhone or iPad", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (X11; Linux x86_64)",
    );

    render(<HomeScreenHint />);

    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });
});
