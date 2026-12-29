import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  NotesBar,
  NotesButton,
  readNotesHidden,
  saveNotesHidden,
} from "@/components/setlists/notes-bar";

describe("NotesBar", () => {
  beforeEach(() => window.localStorage.clear());

  it("should hide the notes on a tap", () => {
    const onHide = vi.fn();

    render(<NotesBar notes="Skip verse 2" isHidden={false} onHide={onHide} />);
    fireEvent.click(screen.getByRole("button", { name: "Hide notes" }));

    expect(onHide).toHaveBeenCalledOnce();
  });

  it("should still show what the chart has to say while the notes are hidden", () => {
    render(
      <NotesBar notes="Skip verse 2" notice="Which key?" isHidden onHide={vi.fn()} />,
    );

    expect(screen.getByText("Which key?")).toBeInTheDocument();
    expect(screen.queryByText("Skip verse 2")).not.toBeInTheDocument();
  });

  it("should remember on this device that notes are hidden", () => {
    expect(readNotesHidden()).toBe(false);
    saveNotesHidden(true);
    expect(readNotesHidden()).toBe(true);
  });

  it("should bring the notes back", () => {
    const onClick = vi.fn();

    render(<NotesButton hasNotes isAboveBar={false} onClick={onClick} />);
    fireEvent.click(screen.getByRole("button", { name: "Show notes" }));

    expect(onClick).toHaveBeenCalledOnce();
  });

  it("should open the notes for editing only where they can be edited", () => {
    const onEdit = vi.fn();
    const { rerender } = render(
      <NotesBar notes="Skip verse 2" isHidden={false} onHide={vi.fn()} onEdit={onEdit} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Edit notes" }));
    expect(onEdit).toHaveBeenCalledOnce();

    rerender(<NotesBar notes="Skip verse 2" isHidden={false} onHide={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Edit notes" })).not.toBeInTheDocument();
  });

  it("should say that hidden notes changed", () => {
    render(<NotesButton hasNotes isNew isAboveBar={false} onClick={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Show new notes" })).toHaveTextContent("New notes");
  });
});
