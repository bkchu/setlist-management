import { MAX_NOTES_LENGTH, MAX_TITLE_LENGTH } from "@/lib/limits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { KeyChips, countChartsByKey } from "@/components/songs/key-chips";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { toast } from "sonner";
import { Song, SongFile, MusicalKey, KeyedSongFiles } from "@/types";
import { useCallback, useEffect, useRef, useState } from "react";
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
  onSubmit: (
    song: SongFormData,
    meta?: { selectedKey: string }
  ) => Promise<unknown> | void;
  variant?: "dialog" | "inline";
}

export function SongForm({
  open,
  onOpenChange,
  song,
  onSubmit,
  variant = "dialog",
}: SongFormProps) {
  const { user } = useAuth();
  // Initialize form data with proper fallback logic
  const initializeFormData = useCallback(() => {
    const baseData = {
      title: song?.title || "",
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
  }, [song]);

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

    // A new song starts with no key so a chart is never filed under a key nobody chose.
    let initialKey = "";
    if (nextData.keyedFiles) {
      const keysWithFiles = Object.entries(nextData.keyedFiles).filter(
        ([, files]) => files && files.length > 0
      );
      if (keysWithFiles.length > 0) {
        initialKey = keysWithFiles[0][0];
      }
    }
    setSelectedKey(initialKey);
  }, [open, initializeFormData, variant]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  // Helper to get files for current selected key
  const getCurrentFiles = (): SongFile[] => {
    if (!formData.keyedFiles || !selectedKey) return [];
    return formData.keyedFiles[selectedKey as MusicalKey] || [];
  };

  // Helper to update files for current selected key
  const updateFilesForKey = (files: SongFile[]) => {
    setFormData((prev) => ({
      ...prev,
      keyedFiles: { ...prev.keyedFiles, [selectedKey]: files },
    }));
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || !user) return;
    if (!user.organizationId) {
      toast.error("Missing organization", {
        description:
          "You must select or belong to an organization to upload files.",
      });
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
          addFiles: newFiles.map((file) => ({ musicalKey: selectedKey, file })),
        });
      }

      updateFilesForKey([...getCurrentFiles(), ...newFiles]);

      toast.success("Files uploaded", {
        description: `Successfully uploaded ${files.length} file(s) for key ${selectedKey}`,
      });
    } catch (error) {
      console.error(error);
      toast.error("Upload failed", {
        description: "Failed to upload files. Please try again.",
      });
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

      updateFilesForKey(
        getCurrentFiles().filter((file) => file.path !== fileToRemove.path)
      );

      toast.success("File removed", {
        description: "The file has been removed",
      });
    } catch (error) {
      console.error(error);
      toast.error("Error", {
        description: "Failed to remove file",
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.title) {
      toast.error("Missing title", {
        description: "Please provide a song title",
      });
      return;
    }

    if (variant === "inline" && !selectedKey) {
      toast.error("Pick a key", {
        description: "Choose the key this song is played in for the setlist",
      });
      return;
    }

    setIsSubmitting(true);

    try {
      await onSubmit(song ? getTextChanges(openedWith, formData) : formData, {
        selectedKey,
      });
      if (variant === "dialog") {
        onOpenChange?.(false);
        toast.success(song ? "Song updated" : "Song saved");
      }
    } catch (error) {
      console.error(error);
      toast.error("Error", {
        description: "Failed to save the song",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const isEditing = Boolean(song);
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

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <Label className="text-xs sm:text-sm font-medium text-foreground/90">
            {variant === "inline" ? "Key and chart" : "Charts by key"}
          </Label>
          <p className="text-xs text-muted-foreground">
            {variant === "inline"
              ? "Pick the key for this setlist. The chart you upload is filed under it."
              : "Pick a key, then upload its chart. A dot marks the keys that have one."}
          </p>
        </div>

        <KeyChips
          selectedKey={selectedKey}
          onSelect={setSelectedKey}
          chartCounts={countChartsByKey(formData.keyedFiles)}
        />

        <div>
          <input
            type="file"
            id="files"
            className="hidden"
            multiple
            accept=".pdf,.jpg,.jpeg,.png"
            onChange={handleFileUpload}
            disabled={isUploading || !selectedKey}
          />
          <label
            htmlFor="files"
            aria-disabled={isUploading || !selectedKey}
            className="inline-flex h-8 cursor-pointer items-center justify-center gap-2 rounded-md border border-hairline px-3.5 text-title text-fg transition-colors duration-fast ease-out-quart hover:bg-surface-elevated hover:border-hairline-strong active:bg-surface-elevated touch:h-11 touch:px-4 aria-disabled:pointer-events-none aria-disabled:opacity-40"
          >
            {isUploading ? (
              <Loader2Icon className="h-4 w-4 animate-spin" />
            ) : (
              <UploadIcon className="h-4 w-4" />
            )}
            <span className="truncate">
              {isUploading
                ? "Uploading"
                : selectedKey
                ? `Upload chart for ${selectedKey}`
                : "Pick a key to upload"}
            </span>
          </label>
        </div>

        {getCurrentFiles().length > 0 && (
          <div className="space-y-1.5">
            {getCurrentFiles().map((file) => (
              <div
                key={file.path}
                className="flex items-center justify-between rounded-md border border-hairline bg-surface-sunken px-3 py-1.5 text-body"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FileIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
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
        <div className="flex justify-end gap-2 pt-2">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2Icon className="mr-2 h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : isEditing ? (
              "Save Changes"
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
                ? "Update song details and chord sheets."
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
