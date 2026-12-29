import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { SetlistRowExtras } from "@/components/setlists/setlist-row-extras";

const order = [{ id: "verse", type: "verse" as const, label: "Verse 1", repeat: 1 }];

function renderExtras(overrides: Partial<ComponentProps<typeof SetlistRowExtras>> = {}) {
  return render(
    <SetlistRowExtras
      onWatch={vi.fn()}
      notes={{ notes: "Skip verse 2", sectionOrder: order }}
      hasNewNotes={false}
      onReadNotes={vi.fn()}
      onEditNotes={vi.fn()}
      {...overrides}
    />,
  );
}

describe("SetlistRowExtras", () => {
  it("should keep the notes closed until someone asks for them", async () => {
    const onReadNotes = vi.fn();

    renderExtras({ onReadNotes });

    const toggle = screen.getByRole("button", { name: "Notes" });

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("Skip verse 2").closest("[inert]")).not.toBeNull();
    expect(onReadNotes).not.toHaveBeenCalled();

    await userEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Skip verse 2").closest("[inert]")).toBeNull();
    expect(onReadNotes).toHaveBeenCalledOnce();
  });

  it("should not count closing the notes as reading them again", async () => {
    const onReadNotes = vi.fn();

    renderExtras({ onReadNotes });
    await userEvent.click(screen.getByRole("button", { name: "Notes" }));
    await userEvent.click(screen.getByRole("button", { name: "Notes" }));

    expect(onReadNotes).toHaveBeenCalledOnce();
  });

  it("should say when the notes changed", () => {
    renderExtras({ hasNewNotes: true });

    expect(screen.getByRole("button", { name: "New notes" })).toBeInTheDocument();
  });

  it("should call a section order without notes an order", async () => {
    const onEditNotes = vi.fn();

    renderExtras({ notes: { notes: "", sectionOrder: order }, onEditNotes });
    await userEvent.click(screen.getByRole("button", { name: "Order" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit order" }));

    expect(onEditNotes).toHaveBeenCalledOnce();
  });

  it("should take no room without a video or notes", () => {
    const { container } = renderExtras({ notes: undefined });

    expect(container).toBeEmptyDOMElement();
  });
});
