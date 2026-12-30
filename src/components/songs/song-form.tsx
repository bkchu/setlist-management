import { MAX_NOTES_LENGTH, MAX_TITLE_LENGTH } from "@/lib/limits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { listCharts } from "@/lib/chords/chart-key";
import { KeyPicker } from "@/components/songs/key-picker";
import { SimilarSongs } from "@/components/songs/similar-songs";
import type { SongLibrary } from "@/components/songs/similar-songs";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { toast } from "sonner";
import { Song, SongFile, KeyedSongFiles } from "@/types";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  FileIcon,
  Loader2Icon,
  TrashIcon,
  UploadIcon,
} from "lucide-react";
import type { SongFileChanges } from "@/api/songs/put";
import { uploadSongFile } from "@/lib/storage";
import { useAuth } from "@/hooks/use-auth";
import { useIsMobile } from "@/hooks/use-is-mobile";

type SongTextFields = Pick<Song, "title" | "artist" | "notes">;
/** A new song comes whole; an edited one brings only the fields and files that changed. */
type SongFormData = Partial<Song> & SongFileChanges;

/** Keeps only the text that differs from what the form opened with, so an old copy cannot undo the rest. */
function getTextChanges(
  opened: Partial<SongTextFields>,
  edited: Partial<SongTextFields>
): Partial<SongTextFields> {
  return {
    title: edited.title === opened.title ? undefined : edited.title,
    artist: edited.artist === opened.artist ? undefined : edited.artist,
    notes: edited.notes === opened.notes ? undefined : edited.notes,
  };
}

interface SongFormProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  song?: Song;
  /** What a new song's title starts as. */
  initialTitle?: string;
  /** The songs there already are, so that a new one is not a second copy of one of them. */
  library?: SongLibrary;
  onSubmit: (
    song: SongFormData,
    meta?: { selectedKey: string }
  ) => Promise<unknown> | void;
  variant?: "dialog" | "inline";
  /** More fields for the setlist the song goes into, shown under its key. */
  children?: ReactNode;
}

/** Takes one chart out of the form, whichever key it is under. */
function withoutFile(formData: Partial<Song>, path: string): Partial<Song> {
  const keyedFiles = Object.fromEntries(
    Object.entries(formData.keyedFiles ?? {}).map(([key, files]) => [
      key,
      (files ?? []).filter((file) => file.path !== path),
    ])
  );

  return {
    ...formData,
    files: (formData.files ?? []).filter((file) => file.path !== path),
    keyedFiles,
  };
}

export function SongForm({
  open,
  onOpenChange,
  song,
  initialTitle = "",
  library,
  onSubmit,
  variant = "dialog",
  children,
}: SongFormProps) {
  const { user } = useAuth();
  // Initialize form data with proper fallback logic
  const initializeFormData = useCallback(() => {
    const baseData = {
      title: song?.title || initialTitle,
      artist: song?.artist || "",
      notes: song?.notes || "",
      files: song?.files || [],
    };

    // Handle keyedFiles initialization
    let keyedFiles: KeyedSongFiles = {};

    if (song?.keyedFiles && Object.keys(song.keyedFiles).length > 0) {
      // Use existing keyedFiles if available
      keyedFiles = song.keyedFiles;
    } else {
      // Start with empty structure
      keyedFiles = {};
    }

    return {
      ...baseData,
      keyedFiles,
    };
  }, [song, initialTitle]);

  const [formData, setFormData] = useState<Partial<Song>>(initializeFormData());
  const [openedWith, setOpenedWith] = useState<Partial<Song>>(formData);
  const wasOpenRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string>("");

  // Reset form when it opens
  useEffect(() => {
    // For inline variant, initialize on mount; for dialog variant, initialize when opened
    const isShown = variant === "inline" || Boolean(open);
    const isOpening = isShown && !wasOpenRef.current;

    wasOpenRef.current = isShown;

    // The song can refresh while the form is open, and that must not replace what was typed.
    if (!isOpening) {
      return;
    }

    const nextData = initializeFormData();
    setOpenedWith(nextData);
    setFormData(nextData);

    // The key is for the setlist the song goes into, so nobody's choice is assumed.
    setSelectedKey("");
  }, [open, initializeFormData, variant]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || !user) return;
    if (!user.organizationId) {
      toast.error("Join or create a team first, then upload the chart.");
      return;
    }

    setIsUploading(true);

    try {
      const newFiles: SongFile[] = [];

      for (const file of files) {
        const filePath = await uploadSongFile({
          organizationId: user.organizationId,
          file,
        });

        newFiles.push({
          id: crypto.randomUUID(),
          name: file.name, // Keep original name for display
          path: filePath,
          type: file.type,
          size: file.size,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }

      // If editing an existing song, submit immediately to persist changes
      if (song) {
        await onSubmit({
          ...getTextChanges(openedWith, formData),
          addFiles: newFiles.map((file) => ({ file })),
        });
      }

      setFormData((prev) => ({ ...prev, files: [...(prev.files ?? []), ...newFiles] }));

      toast.success(newFiles.length === 1 ? "Chart uploaded" : "Charts uploaded");
    } catch (error) {
      console.error(error);
      toast.error("Couldn't upload the chart. Try again.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemoveFile = async (fileToRemove: SongFile) => {
    try {
      // If editing an existing song, submit immediately to persist changes
      if (song) {
        await onSubmit({
          ...getTextChanges(openedWith, formData),
          removeFilePaths: [fileToRemove.path],
        });
      }

      setFormData((prev) => withoutFile(prev, fileToRemove.path));

      toast.success("Chart removed");
    } catch (error) {
      console.error(error);
      toast.error("Couldn't remove the chart. Try again.");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.title) {
      toast.error("Give the song a title first.");
      return;
    }

    if (variant === "inline" && !selectedKey) {
      toast.error("Pick the key the team plays this song in.");
      return;
    }

    setIsSubmitting(true);

    try {
      await onSubmit(song ? getTextChanges(openedWith, formData) : formData, {
        selectedKey,
      });
      if (variant === "dialog") {
        onOpenChange?.(false);
        toast.success(song ? "Song saved" : "Song added");
      }
    } catch (error) {
      console.error(error);
      toast.error("Couldn't save the song. Try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const isEditing = Boolean(song);
  const charts = listCharts(formData);
  const isMobile = useIsMobile();

  const formBody = (
    <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
      {/* Title field */}
      <div className="flex flex-col gap-1.5 sm:gap-2">
        <Label
          htmlFor="title"
          className="text-xs sm:text-sm font-medium text-foreground/90"
        >
          Title
        </Label>
        <Input
          id="title"
              maxLength={MAX_TITLE_LENGTH}
          name="title"
          value={formData.title}
          onChange={handleChange}
          placeholder="Amazing Grace"
          className="h-11"
          required
        />
      </div>

      {library && !song && !isSubmitting && (open || variant === "inline") ? (
        <SimilarSongs title={formData.title ?? ""} library={library} />
      ) : null}

      {/* Artist field */}
      <div className="flex flex-col gap-1.5 sm:gap-2">
        <Label
          htmlFor="artist"
          className="text-xs sm:text-sm font-medium text-foreground/90"
        >
          Artist
        </Label>
        <Input
          id="artist"
              maxLength={MAX_TITLE_LENGTH}
          name="artist"
          value={formData.artist}
          onChange={handleChange}
          placeholder="John Newton"
          className="h-11"
        />
      </div>

      {/* Notes field */}
      <div className="flex flex-col gap-1.5 sm:gap-2">
        <Label
          htmlFor="notes"
          className="text-xs sm:text-sm font-medium text-foreground/90"
        >
          Notes
        </Label>
        <Textarea
          id="notes"
              maxLength={MAX_NOTES_LENGTH}
          name="notes"
          value={formData.notes}
          onChange={handleChange}
          placeholder="Add notes about the song (optional)"
          rows={3}
          className="text-sm resize-none"
        />
      </div>

      {variant === "inline" ? (
        <div className="flex flex-col gap-2">
          <Label className="text-xs sm:text-sm font-medium text-foreground/90">
            Key for this setlist
          </Label>
          <KeyPicker selectedKey={selectedKey} onSelect={setSelectedKey} />
        </div>
      ) : null}

      {children}

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <Label className="text-xs sm:text-sm font-medium text-foreground/90">Charts</Label>
          <p className="text-xs text-muted-foreground">
            Upload a chart in any key. Once you save, you can see it in every other key.
          </p>
        </div>

        <div>
          <input
            type="file"
            id="files"
            className="hidden"
            multiple
            accept=".pdf,.jpg,.jpeg,.png"
            onChange={handleFileUpload}
            disabled={isUploading}
          />
          <label
            htmlFor="files"
            aria-disabled={isUploading}
            className="inline-flex h-8 cursor-pointer items-center justify-center gap-2 rounded-md border border-hairline px-3.5 text-title text-fg transition-colors duration-fast ease-out-quart hover:bg-surface-elevated hover:border-hairline-strong active:bg-surface-elevated touch:h-11 touch:px-4 aria-disabled:pointer-events-none aria-disabled:opacity-40"
          >
            {isUploading ? (
              <Loader2Icon className="h-4 w-4 animate-spin" />
            ) : (
              <UploadIcon className="h-4 w-4" />
            )}
            <span className="truncate">
              {isUploading ? "Uploading" : "Upload chart"}
            </span>
          </label>
        </div>

        {charts.length > 0 && (
          <div className="space-y-1.5">
            {charts.map((file) => (
              <div
                key={file.path}
                className="flex items-center justify-between rounded-md border border-hairline bg-surface-sunken px-3 py-1.5 text-body"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FileIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
                  {file.musicalKey ? (
                    <span className="shrink-0 font-mono text-label text-fg-muted">
                      {file.musicalKey}
                    </span>
                  ) : null}
                  <span className="truncate text-foreground/90">
                    {file.name}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="shrink-0 hover:text-coral"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => handleRemoveFile(file)}
                >
                  <TrashIcon className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Actions */}
      {variant === "dialog" ? (
        <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-hairline mt-2 -mx-5 px-5 py-4">
          <Button
            type="button"
            variant="ghost"
            disabled={isSubmitting}
            onClick={() => onOpenChange?.(false)}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2Icon
                  className="h-3 w-3 animate-spin"
                  strokeWidth={1.75}
                />
                Saving
              </>
            ) : isEditing ? (
              "Save changes"
            ) : (
              "Add song"
            )}
          </Button>
        </div>
      ) : (
        <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 flex justify-end gap-1.5 border-t border-hairline bg-surface-overlay px-5 py-3">
          <Button
            type="button"
            variant="ghost"
            disabled={isSubmitting}
            onClick={() => onOpenChange?.(false)}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2Icon className="mr-2 h-4 w-4 animate-spin" />
                Saving
              </>
            ) : isEditing ? (
              "Save changes"
            ) : (
              "Add song"
            )}
          </Button>
        </div>
      )}
    </form>
  );

  if (variant === "dialog") {
    return (
      <Drawer
        open={open}
        onOpenChange={onOpenChange}
        direction={isMobile ? "bottom" : "right"}
        shouldScaleBackground={false}
      >
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>{isEditing ? "Edit song" : "New song"}</DrawerTitle>
            <DrawerDescription>
              {isEditing
                ? "The whole team sees these changes."
                : "Add a song to your library."}
            </DrawerDescription>
          </DrawerHeader>

          <div className="flex-1 overflow-y-auto px-5 py-5">{formBody}</div>
        </DrawerContent>
      </Drawer>
    );
  }

  return <div className="flex flex-col gap-4">{formBody}</div>;
}
