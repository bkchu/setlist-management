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
import { useReadCharts } from "@/hooks/use-read-charts";
import { useSongNotice } from "@/hooks/use-song-notice";
import { useSongs } from "@/hooks/use-songs";
import { toast } from "sonner";
import { isReadingStatus, listDoubtfulKeys, needsKeyAnswer, pickCharts } from "@/lib/chords/chart-key";
import { computeRowReadiness } from "@/lib/setlist-readiness";
import { describeSongKey, findNoticedChart } from "@/lib/chords/chart-notice";
import { pluralize } from "@/lib/pluralize";
import {
  AVAILABLE_KEYS,
  Song,
  hasFilesForSpecificKey,
  normalizeSectionOrder,
  Setlist,
  SetlistSong,
} from "@/types";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { SuggestedKeys } from "@/components/setlists/SuggestedKeys";
import { FileSection } from "@/components/setlists/FileSection";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SongForm } from "@/components/songs/song-form";
import { useAuth } from "@/hooks/use-auth";
import { useCreateSong } from "@/api/songs/post";
import { SectionOrderEditor } from "@/components/songs/section-order-editor";
import { SectionOrder } from "@/types/song";
import { KeyPicker, listUploadedKeys } from "@/components/songs/key-picker";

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

const NO_SONG = {};

/** Says what is left to do about the chart of a song that was just added. */
function describeNextStep(added: SetlistSong): string {
  const readiness = computeRowReadiness(added);

  if (readiness.kind === "which-key") {
    return " Next, set the page key of its chart.";
  }

  if (readiness.kind === "ready") {
    return readiness.checkCount ? ` ${pluralize(readiness.checkCount, "chord")} to check.` : "";
  }

  const { files, isWrongKey, unread } = pickCharts(added.song, added.key);
  const notice = findNoticedChart(files, {
    askedKey: added.key,
    isReading: files.some(isReadingStatus),
    isWrongKey,
    isReadingPointless: !unread?.length,
  })?.notice;
  const hasFailed = files.some(({ reading }) => reading?.status === "failed");

  return notice && !notice.wait && (hasFailed || notice.actions.length === 0)
    ? ` ${notice.text}`
    : "";
}

interface AddSongDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  setlist: Setlist;
  songsNotInSetlist: Song[];
  /** Rejects, after telling the person why, when the song was not added. */
  onSongAdded: (newSong: SetlistSong) => Promise<void>;
  /** Opens the chords to check on a song's chart. */
  onCheckChords: (songId: string) => void;
  setlists: Setlist[];
}

export function AddSongDialog({
  isOpen,
  onOpenChange,
  setlist,
  songsNotInSetlist,
  onSongAdded,
  onCheckChords,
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
  const [showNotes, setShowNotes] = useState(false);
  const [activeTab, setActiveTab] = useState<"create" | "existing">("existing");
  const navigate = useNavigate();
  // The list has the newest copy, with a chart that was just added or read.
  const selectedSong =
    songs.find((song) => song.id === selectedSongInModal?.id) ?? selectedSongInModal;

  const readCharts = useReadCharts();
  const { notice, pick } = useSongNotice(selectedSong ?? NO_SONG, addSongForm.key);

  const handleKeyChange = (key: string) => {
    setAddSongForm((prev) => ({ ...prev, key }));

    if (selectedSong) {
      readCharts(pickCharts(selectedSong, key).unread ?? []);
    }
  };

  const resetState = () => {
    setAddSongForm({ songId: "", key: "", notes: "", sectionOrder: [] });
    setSelectedSongInModal(null);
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

    const { files } = pickCharts(song, addSongForm.key || song.default_key);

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

      const readiness = computeRowReadiness(newSong);
      const hasChordsToCheck = readiness.kind === "ready" && Boolean(readiness.checkCount);

      // Success toast with optional action to upload a file if missing
      const hasChart = files.length > 0;
      toast.success("Song added", {
        description: hasChart
          ? `${song.title} is in ${addSongForm.key}.${describeNextStep(newSong)}`
          : `${song.title} is in ${addSongForm.key}. It has no chart yet. Upload one now or later from the song page.`,
        action: hasChart
          ? hasChordsToCheck
            ? { label: "Check", onClick: () => onCheckChords(song.id) }
            : undefined
          : {
              label: "Upload chart",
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
      <DialogContent
        className="w-[calc(100vw-2rem)] max-w-md max-h-[90vh] overflow-y-auto"
        // A tap beside the dialog is easy to make by accident, and would drop the picked song or what was typed.
        onInteractOutside={(eventArgs) =>
          (addSongForm.songId || activeTab === "create") && eventArgs.preventDefault()
        }
      >
        <DialogHeader>
          <DialogTitle>Add song to setlist</DialogTitle>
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
                <Label>Song</Label>
                <SongSearchCombobox
                  songs={songsNotInSetlist}
                  value={addSongForm.songId}
                  onSelect={(songId) => {
                    const selected = songs.find((s) => s.id === songId);

                    // A message from the last song added would lie over the Add button.
                    toast.dismiss();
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
              {selectedSong && (
                <div className="flex flex-col gap-3">
                  <Label>Key</Label>
                  <SuggestedKeys
                    songId={addSongForm.songId}
                    setlists={setlists}
                    selectedKey={addSongForm.key}
                    onSelectKey={handleKeyChange}
                  />
                  <KeyPicker
                    selectedKey={addSongForm.key}
                    onSelect={handleKeyChange}
                    uploadedKeys={listUploadedKeys(selectedSong.keyedFiles)}
                    doubtfulKeys={pick.files.flatMap(listDoubtfulKeys)}
                    detail={
                      notice?.wait
                        ? notice.text
                        : describeSongKey(selectedSong, addSongForm.key)
                    }
                    isWaiting={Boolean(notice?.wait)}
                  />
                  <FileSection
                    selectedSong={selectedSong}
                    selectedKey={addSongForm.key}
                  />
                </div>
              )}
              {addSongForm.songId && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Section order</Label>
                    <Button
                      variant="ghost"
                      size="sm"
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
                  <Label>Notes</Label>
                  <Button
                    variant="ghost"
                    size="sm"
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
          <DialogFooter className="sticky -bottom-5 -mx-5 -mb-5 flex-row justify-end gap-1.5 border-t border-hairline bg-surface-overlay px-5 py-3">
            <Button
              variant="ghost"
              onClick={() => {
                resetState();
                onOpenChange(false);
              }}
            >
              Cancel
            </Button>
            {/* The likely answer to an open question is the one gold button then. */}
            <Button
              variant={pick.files.some(needsKeyAnswer) ? "outline" : "default"}
              onClick={handleAddNewSong}
              disabled={isAddingSong || !selectedSongInModal || !addSongForm.key}
            >
              {isAddingSong ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Adding
                </>
              ) : (
                addSongForm.key ? `Add in ${addSongForm.key}` : "Add song"
              )}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
