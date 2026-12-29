import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it } from "vitest";
import { SongNotesField } from "@/components/setlists/song-notes-field";
import type { SongNotes } from "@/lib/song-notes";

const chorus = { id: "chorus", type: "chorus" as const, label: "Chorus", repeat: 1 };

/** Keeps what the field changes, the way a dialog does. */
function Field({
  start = { notes: "", sectionOrder: [] },
  ...rest
}: { start?: SongNotes } & Omit<ComponentProps<typeof SongNotesField>, "value" | "onChange">) {
  const [value, setValue] = useState(start);

  return <SongNotesField value={value} onChange={setValue} {...rest} />;
}

describe("SongNotesField", () => {
  it("should move an order typed in the notes to the section order", async () => {
    render(<Field />);
    await userEvent.type(screen.getByLabelText("Notes"), "Keys only{enter}v1 c v2 c");
    await userEvent.click(screen.getByRole("button", { name: "Use as section order" }));

    expect(screen.getByLabelText("Notes")).toHaveValue("Keys only");
    expect(screen.getByText("V2")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use as section order" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change order" })).toBeInTheDocument();
  });

  it("should bring back the notes and order from an earlier setlist", async () => {
    render(
      <Field
        lastNotes={{ notes: "Acoustic only", sectionOrder: [chorus], date: "2026-11-21T12:00:00Z" }}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Use the notes from Nov 21" }));

    expect(screen.getByLabelText("Notes")).toHaveValue("Acoustic only");
    expect(screen.getByText("C")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Use the notes from/ })).not.toBeInTheDocument();
  });

  it("should keep the order already set when the earlier notes had none", async () => {
    render(
      <Field
        start={{ notes: "", sectionOrder: [chorus] }}
        lastNotes={{ notes: "Acoustic only", sectionOrder: [], date: "2026-11-21T12:00:00Z" }}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Use the notes from Nov 21" }));

    expect(screen.getByText("C")).toBeInTheDocument();
  });

  it("must not offer earlier notes over ones already written", () => {
    render(
      <Field
        start={{ notes: "Skip verse 2", sectionOrder: [] }}
        lastNotes={{ notes: "Acoustic only", sectionOrder: [], date: "2026-11-21T12:00:00Z" }}
      />,
    );

    expect(screen.queryByText("Acoustic only")).not.toBeInTheDocument();
  });
});
