import { useState } from "react";
import { toast } from "sonner";
import { useSetChartKey } from "@/api/chart-readings/put";
import { KeyPicker } from "@/components/songs/key-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { describeKeyDoubt } from "@/lib/chords/chart-notice";
import { isConflictError } from "@/lib/server-fn-error";
import type { SongFile } from "@/types";

interface PageKeyDialogProps {
  file: Pick<SongFile, "id" | "reading"> & { musicalKey?: string };
  onClose: () => void;
  /** Called after the key is saved, before the dialog closes. */
  onSaved?: () => void;
  /** Where to put the dialog in the page, for a viewer that may be fullscreen. */
  container?: HTMLElement | null;
}

/** Corrects which key a chart is written in, apart from the picker that shows it in another. A key the page's own chords don't fit takes a second tap. */
function PageKeyDialog({ file, onClose, onSaved, container }: PageKeyDialogProps) {
  const { mutate: saveKey, isPending } = useSetChartKey();
  const [doubtedKey, setDoubtedKey] = useState<string>();
  const doubt = doubtedKey ? describeKeyDoubt(file.reading?.readKey, doubtedKey) : undefined;

  const handleSave = (musicalKey: string, isOverruling = false) =>
    saveKey(
      { songFileId: file.id, musicalKey, isOverruling },
      {
        onSuccess: () => {
          onSaved?.();
          onClose();
        },
        onError: (error) => {
          if (isConflictError(error)) {
            setDoubtedKey(musicalKey);
          } else {
            toast.error("Couldn't save the key. Try again.");
          }
        },
      },
    );

  const handleSelect = (musicalKey: string) => {
    if (describeKeyDoubt(file.reading?.readKey, musicalKey)) {
      setDoubtedKey(musicalKey);
    } else {
      handleSave(musicalKey);
    }
  };

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent container={container} className="z-70 w-[calc(100vw-2rem)] max-w-md">
        <DialogHeader>
          <DialogTitle>Which key is this chart written in?</DialogTitle>
          <DialogDescription>
            Pick the key of the chords you see on the original chart. This is for the whole team. The
            team's key stays the same.
          </DialogDescription>
        </DialogHeader>
        <KeyPicker
          selectedKey={doubtedKey ?? file.musicalKey ?? ""}
          disabled={isPending}
          onSelect={handleSelect}
        />
        {doubtedKey && doubt ? (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <p role="status" className="min-w-40 flex-1 text-body text-fg">
              {doubt.text}
            </p>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={isPending}
              onClick={() => handleSave(doubtedKey, true)}
            >
              {doubt.confirmLabel}
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export { PageKeyDialog };
