import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogHeader,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SongSearchCombobox } from "@/components/songs/song-search-combobox";
import { useSongs } from "@/hooks/use-songs";
import { toast } from "sonner";
import { signSongFilePath } from "@/lib/storage";
import {
  AVAILABLE_KEYS,
  Song,
  getFilesForKey,
  hasFilesForSpecificKey,
  normalizeSectionOrder,
  Setlist,
  SetlistSong,
  MusicalKey,
} from "@/types";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { SuggestedKeys } from "@/components/setlists/SuggestedKeys";
import { FileSection } from "@/components/setlists/FileSection";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SongForm } from "@/components/songs/song-form";
import { useAuth } from "@/hooks/use-auth";
import { useCreateSong } from "@/api/songs/post";
import { SectionOrderEditor } from "@/components/songs/section-order-editor";
import { SectionOrder } from "@/types/song";
import { KeyChips, countChartsByKey } from "@/components/songs/key-chips";

/** The key a newly picked song starts in: its default, else its only key with a chart, else none. */
function initialKeyFor(song: Song | undefined): string {
  if (!song) {
    return "";
  }

  if (song.default_key) {
    return song.default_key;
  }

  const keysWithCharts = AVAILABLE_KEYS.filter((key) =>
    hasFilesForSpecificKey(song, key)
  );

  return keysWithCharts.length === 1 ? keysWithCharts[0] : "";
}

interface AddSongDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  setlist: Setlist;
  songsNotInSetlist: Song[];
  /** Rejects, after telling the person why, when the song was not added. */
  onSongAdded: (newSong: SetlistSong) => Promise<void>;
  setlists: Setlist[];
}

export function AddSongDialog({
  isOpen,
  onOpenChange,
  setlist,
  songsNotInSetlist,
  onSongAdded,
  setlists,
}: AddSongDialogProps) {
  const { songs } = useSongs();
  const { user } = useAuth();
  const createSong = useCreateSong();
  const [isAddingSong, setIsAddingSong] = useState(false);
  const [addSongForm, setAddSongForm] = useState({
    songId: "",
    key: "",
    notes: "",
    sectionOrder: [] as SectionOrder,
  });
  const [selectedSongInModal, setSelectedSongInModal] = useState<Song | null>(
    null
  );
  const [previewFileUrl, setPreviewFileUrl] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [activeTab, setActiveTab] = useState<"create" | "existing">("existing");
  const navigate = useNavigate();

  const resetState = () => {
    setAddSongForm({ songId: "", key: "", notes: "", sectionOrder: [] });
    setSelectedSongInModal(null);
    setPreviewFileUrl(null);
    setIsPreviewLoading(false);
    setShowNotes(false);
  };

  const handleAddNewSong = async () => {
    if (isAddingSong) return;

    if (!setlist) {
      toast.error("No setlist selected", {
        description: "Unable to determine which setlist to add the song to",
      });
      return;
    }

    if (!addSongForm.songId) {
      toast.error("No song selected", {
        description: "Please select a song to add",
      });
      return;
    }

    const song = songs.find((s) => s.id === addSongForm.songId);
    if (!song) {
      toast.error("Song not found", {
        description: "The selected song could not be found",
      });
      return;
    }

    const files = getFilesForKey(song, addSongForm.key || song.default_key);

    const songAlreadyInSetlist = setlist.songs.some(
      (s) => s.songId === addSongForm.songId
    );
    if (songAlreadyInSetlist) {
      toast.error("Song already in setlist", {
        description: "This song is already in the setlist",
      });
      return;
    }

    setIsAddingSong(true);
    try {
      const tempId = crypto.randomUUID();
      const newSong: SetlistSong = {
        id: tempId,
        songId: addSongForm.songId,
        order: setlist.songs.length + 1,
        key: addSongForm.key,
        notes: addSongForm.notes,
        sectionOrder: addSongForm.sectionOrder,
        title: song.title,
        artist: song.artist,
        song,
      };

      try {
        await onSongAdded(newSong);
      } catch {
        // The page has said why; staying open keeps the picked song, key and notes.
        return;
      }

      // Close and reset form before showing toast to reduce perceived complexity
      setAddSongForm({ songId: "", key: "", notes: "", sectionOrder: [] });
      setSelectedSongInModal(null);
      setShowNotes(false);
      onOpenChange(false);

      const selectedKeyLabel = `Key ${addSongForm.key}`;

      // Success toast with optional action to upload a file if missing
      const hasFileForKey = files.length > 0;
      toast.success("Song added", {
        description: hasFileForKey
          ? `${song.title} was added in ${selectedKeyLabel}.`
          : `${song.title} was added in ${selectedKeyLabel}. No file exists yet. Upload it now or later from the song page.`,
        action: hasFileForKey
          ? undefined
          : {
              label: "Upload file",
              onClick: () => navigate({ to: "/song/$id", params: { id: song.id } }),
            },
      });
    } catch (error) {
      console.error("Error adding song to setlist:", error);
      toast.error("Error adding song", {
        description:
          error instanceof Error
            ? error.message
            : "An unexpected error occurred",
      });
    } finally {
      setIsAddingSong(false);
    }
  };

  useEffect(() => {
    if (!selectedSongInModal) {
      setPreviewFileUrl(null);
      return;
    }

    const files = getFilesForKey(
      selectedSongInModal,
      addSongForm.key || selectedSongInModal.default_key
    );

    if (files.length > 0) {
      const file = files[0];
      setIsPreviewLoading(true);
      signSongFilePath(file.path, 3600)
        .then((url) => setPreviewFileUrl(url))
        .catch((err) => {
          console.error("Error creating signed URL", err);
          toast.error("Error loading file preview");
          setPreviewFileUrl(null);
        })
        .finally(() => setIsPreviewLoading(false));
    } else {
      setPreviewFileUrl(null);
    }
  }, [selectedSongInModal, addSongForm.key]);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          resetState();
        }
        onOpenChange(open);
      }}
    >
      <DialogContent className="sm:max-w-md w-[95vw] sm:w-full overflow-y-auto max-h-[90vh] p-4">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold">
            Add song to setlist
          </DialogTitle>
        </DialogHeader>
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as "create" | "existing")}
          className="min-w-0 space-y-4"
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="existing">Add existing</TabsTrigger>
            <TabsTrigger value="create">Create new</TabsTrigger>
          </TabsList>

          <TabsContent value="create">
            {!user?.organizationId ? (
              <div className="text-sm text-muted-foreground">
                You need to select or belong to an organization to create songs.
              </div>
            ) : (
              <SongForm
                variant="inline"
                onSubmit={async (songData, meta) => {
                  try {
                    const created = await createSong.mutateAsync({
                      title: songData.title!,
                      artist: songData.artist,
                      notes: songData.notes,
                      files: songData.files,
                      keyedFiles: songData.keyedFiles,
                      organizationId: user!.organizationId!,
                    });

                    const key = meta?.selectedKey ?? "";
                    const newSetlistSong: SetlistSong = {
                      id: crypto.randomUUID(),
                      songId: created.id,
                      order: setlist.songs.length + 1,
                      key,
                      notes: "",
                      title: created.title,
                      artist: created.artist,
                      song: {
                        id: created.id,
                        title: created.title,
                        artist: created.artist,
                        files: created.files,
                        keyedFiles: created.keyedFiles,
                      },
                    };

                    try {
                      await onSongAdded(newSetlistSong);
                    } catch {
                      // The song itself was created, so a second try must add that one rather than create it again.
                      setSelectedSongInModal(created);
                      setAddSongForm({
                        songId: created.id,
                        key,
                        notes: "",
                        sectionOrder: [],
                      });
                      setActiveTab("existing");
                      return;
                    }

                    onOpenChange(false);
                    toast.success("Song created and added", {
                      description: `${created.title} in key ${key}`,
                    });
                  } catch (error) {
                    toast.error("Error", {
                      description:
                        error instanceof Error
                          ? error.message
                          : "Failed to create song",
                    });
                  }
                }}
              />
            )}
          </TabsContent>

          <TabsContent value="existing">
            <div className="space-y-4">
              <div className="space-y-2 flex flex-col gap-2">
                <Label className="text-sm font-medium">Select song</Label>
                <SongSearchCombobox
                  songs={songsNotInSetlist}
                  value={addSongForm.songId}
                  onSelect={(songId) => {
                    const selected = songs.find((s) => s.id === songId);
                    setSelectedSongInModal(selected || null);
                    setAddSongForm((prev) => ({
                      ...prev,
                      songId,
                      key: initialKeyFor(selected),
                      notes: "",
                      sectionOrder: normalizeSectionOrder(
                        selected?.defaultSectionOrder
                      ),
                    }));
                    setShowNotes(false);
                  }}
                  placeholder="Search for a song to add..."
                />
              </div>
              {selectedSongInModal && (
                <div className="flex flex-col gap-3">
                  <Label className="text-sm font-medium">Key</Label>
                  <KeyChips
                    selectedKey={addSongForm.key}
                    onSelect={(key) =>
                      setAddSongForm((prev) => ({ ...prev, key }))
                    }
                    chartCounts={countChartsByKey(
                      selectedSongInModal.keyedFiles
                    )}
                  />
                  <SuggestedKeys
                    songId={addSongForm.songId}
                    setlists={setlists}
                    selectedKey={addSongForm.key}
                    onSelectKey={(key) =>
                      setAddSongForm((prev) => ({ ...prev, key }))
                    }
                  />
                  <FileSection
                    selectedSong={selectedSongInModal}
                    selectedKey={addSongForm.key}
                    previewFileUrl={previewFileUrl}
                    isPreviewLoading={isPreviewLoading}
                    onFileAdded={(newFile) => {
                      const newKeyedFiles = {
                        ...(selectedSongInModal.keyedFiles || {}),
                      };
                      const key = addSongForm.key as MusicalKey;
                      newKeyedFiles[key] = [
                        ...(newKeyedFiles[key] ?? []),
                        newFile,
                      ];
                      setSelectedSongInModal({
                        ...selectedSongInModal,
                        keyedFiles: newKeyedFiles,
                      });
                    }}
                  />
                </div>
              )}
              {addSongForm.songId && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-medium">Section order</Label>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 px-2 text-xs"
                      onClick={() =>
                        setAddSongForm((prev) => ({
                          ...prev,
                          sectionOrder: normalizeSectionOrder(
                            selectedSongInModal?.defaultSectionOrder
                          ),
                        }))
                      }
                      disabled={
                        !selectedSongInModal?.defaultSectionOrder ||
                        selectedSongInModal.defaultSectionOrder.length === 0
                      }
                    >
                      Use default
                    </Button>
                  </div>
                  <SectionOrderEditor
                    value={addSongForm.sectionOrder}
                    onChange={(sectionOrder) =>
                      setAddSongForm((prev) => ({ ...prev, sectionOrder }))
                    }
                    hideHeader
                  />
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-medium">Notes</Label>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 px-2 text-xs"
                    onClick={() => setShowNotes((v) => !v)}
                  >
                    {showNotes ? "Hide" : "Add notes"}
                  </Button>
                </div>
                {showNotes && (
                  <div className="space-y-1.5">
                    <Textarea
                      value={addSongForm.notes || ""}
                      onChange={(e) =>
                        setAddSongForm((prev) => ({
                          ...prev,
                          notes: e.target.value,
                        }))
                      }
                      placeholder="Add performance notes, cues, or other details"
                      className="min-h-[120px] text-sm"
                    />
                    <p className="text-xs text-muted-foreground">
                      These notes stay with this setlist song and show in
                      fullscreen viewing.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </TabsContent>
        </Tabs>

        {activeTab === "existing" && (
          <DialogFooter className="sticky -bottom-4 -mx-4 -mb-4 border-t border-hairline bg-surface-overlay px-4 py-3">
            <Button
              variant="outline"
              onClick={() => {
                resetState();
                onOpenChange(false);
              }}
              className="px-4"
            >
              Cancel
            </Button>
            <Button
              onClick={handleAddNewSong}
              className="px-4"
              disabled={isAddingSong || !selectedSongInModal || !addSongForm.key}
            >
              {isAddingSong ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Adding...
                </>
              ) : (
                "Add song"
              )}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
