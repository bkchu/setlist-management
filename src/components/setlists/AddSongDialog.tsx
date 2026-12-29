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
import { groupChartsByKey, pickCharts } from "@/lib/chords/chart-key";
import { describeSongKey } from "@/lib/chords/chart-notice";
import type { LastVideo } from "@/lib/song-video";
import {
  Song,
  normalizeSectionOrder,
  Setlist,
  SetlistSong,
} from "@/types";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { SuggestedKeys } from "@/components/setlists/SuggestedKeys";
import { SongVideoField } from "@/components/setlists/song-video-field";
import { FileSection } from "@/components/setlists/FileSection";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SongForm } from "@/components/songs/song-form";
import { useAuth } from "@/hooks/use-auth";
import { useCreateSong } from "@/api/songs/post";
import { SectionOrderEditor } from "@/components/songs/section-order-editor";
import type { SectionOrder, SongVideo } from "@/types/song";
import { KeyPicker, listUploadedKeys } from "@/components/songs/key-picker";

/** The key a newly picked song starts in: its default, else its only key with a chart, else none. */
function initialKeyFor(song: Song | undefined): string {
  if (!song) {
    return "";
  }

  if (song.default_key) {
    return song.default_key;
  }

  const groups = groupChartsByKey(song);

  return groups.length === 1 ? groups[0].key : "";
}

const NO_SONG = {};

interface AddSongDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  setlist: Setlist;
  songsNotInSetlist: Song[];
  /** Rejects, after telling the person why, when the song was not added. */
  onSongAdded: (newSong: SetlistSong) => Promise<void>;
  setlists: Setlist[];
  /** The video each song had in an earlier setlist, by song id. */
  lastVideos?: ReadonlyMap<string, LastVideo>;
}

export function AddSongDialog({
  isOpen,
  onOpenChange,
  setlist,
  songsNotInSetlist,
  onSongAdded,
  setlists,
  lastVideos,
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
    video: undefined as SongVideo | undefined,
  });
  const [selectedSongInModal, setSelectedSongInModal] = useState<Song | null>(
    null
  );
  /** The link given on the "Create new" tab, whose form knows only the song's own fields. */
  const [newSongVideo, setNewSongVideo] = useState<SongVideo>();
  const [showNotes, setShowNotes] = useState(false);
  const [activeTab, setActiveTab] = useState<"create" | "existing">("existing");
  // The list has the newest copy, with a chart that was just added or read.
  const selectedSong =
    songs.find((song) => song.id === selectedSongInModal?.id) ?? selectedSongInModal;

  const readCharts = useReadCharts();
  const { notice } = useSongNotice(selectedSong ?? NO_SONG, addSongForm.key);

  const handleKeyChange = (key: string) => {
    setAddSongForm((prev) => ({ ...prev, key }));

    if (selectedSong) {
      readCharts(pickCharts(selectedSong, key).unread ?? []);
    }
  };

  const resetState = () => {
    setAddSongForm({ songId: "", key: "", notes: "", sectionOrder: [], video: undefined });
    setNewSongVideo(undefined);
    setSelectedSongInModal(null);
    setShowNotes(false);
  };

  const handleAddNewSong = async () => {
    if (isAddingSong) return;

    if (!setlist) {
      toast.error("Open a setlist first, then add the song.");
      return;
    }

    if (!addSongForm.songId) {
      toast.error("Pick a song first.");
      return;
    }

    const song = songs.find((s) => s.id === addSongForm.songId);
    if (!song) {
      toast.error("This song is no longer in your library.");
      return;
    }

    const songAlreadyInSetlist = setlist.songs.some(
      (s) => s.songId === addSongForm.songId
    );
    if (songAlreadyInSetlist) {
      toast.error(`${song.title} is already in this setlist.`);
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
        video: addSongForm.video,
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
      setAddSongForm({ songId: "", key: "", notes: "", sectionOrder: [], video: undefined });
    setNewSongVideo(undefined);
      setSelectedSongInModal(null);
      setShowNotes(false);
      onOpenChange(false);

      toast.success(`${song.title} added in ${addSongForm.key}`);
    } catch (error) {
      // The page has said why.
      console.error("Error adding song to setlist:", error);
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
        // One way out is enough where there are buttons at the bottom.
        closeProps={activeTab === "existing" ? { className: "hidden" } : undefined}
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
                Join or create a team first, then add songs.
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
                      video: newSongVideo,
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
                        video: newSongVideo,
                      });
                      setActiveTab("existing");
                      return;
                    }

                    setNewSongVideo(undefined);
                    onOpenChange(false);
                    toast.success(`${created.title} added in ${key}`);
                  } catch (error) {
                    console.error(error);
                    toast.error("Couldn't add the song. Try again.");
                  }
                }}
              >
                <SongVideoField
                  video={newSongVideo}
                  onChange={setNewSongVideo}
                  songTitle="this song"
                />
              </SongForm>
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
                      video: undefined,
                    }));
                    setShowNotes(false);
                  }}
                  placeholder="Search for a song to add..."
                />
              </div>
              {selectedSong && (
                <div className="flex flex-col gap-3">
                  <Label>Team's key</Label>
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
                    onPickKey={handleKeyChange}
                  />
                  <SongVideoField
                    key={selectedSong.id}
                    video={addSongForm.video}
                    onChange={(video) => setAddSongForm((prev) => ({ ...prev, video }))}
                    songTitle={selectedSong.title}
                    lastVideo={lastVideos?.get(selectedSong.id)}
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
                      placeholder="Skip verse 2, watch the tempo change"
                      className="min-h-[120px] text-sm"
                    />
                    <p className="text-xs text-muted-foreground">
                      Only for this setlist. They show with the chart.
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
            <Button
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
