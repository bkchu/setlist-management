import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogHeader,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SongSearchCombobox } from "@/components/songs/song-search-combobox";
import { useReadCharts } from "@/hooks/use-read-charts";
import { useSongNotice } from "@/hooks/use-song-notice";
import { useSongs } from "@/hooks/use-songs";
import { useSaveProblem } from "@/hooks/use-save-problem";
import { useVideoDraft } from "@/hooks/use-video-draft";
import { toast } from "sonner";
import { groupChartsByKey, pickCharts } from "@/lib/chords/chart-key";
import { describeSongKey } from "@/lib/chords/chart-notice";
import { describeSaveError } from "@/lib/server-fn-error";
import type { LastNotes } from "@/lib/song-notes";
import type { LastVideo } from "@/lib/song-video";
import {
  Song,
  normalizeSectionOrder,
  Setlist,
  SetlistSong,
  SetlistVideoChange,
} from "@/types";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { SuggestedKeys } from "@/components/setlists/SuggestedKeys";
import { SongNotesField } from "@/components/setlists/song-notes-field";
import { SongVideoField } from "@/components/setlists/song-video-field";
import { FileSection } from "@/components/setlists/FileSection";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SongForm } from "@/components/songs/song-form";
import { useAuth } from "@/hooks/use-auth";
import { useCreateSong } from "@/api/songs/post";
import type { SectionOrder } from "@/types/song";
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
  /** Tells the person that the song was added, or rejects when it was not. */
  onSongAdded: (newSong: SetlistSong, videoChange?: SetlistVideoChange) => Promise<void>;
  setlists: Setlist[];
  /** The video each song had in an earlier setlist, by song id. */
  lastVideos?: ReadonlyMap<string, LastVideo>;
  /** What was noted for each song in an earlier setlist, by song id. */
  lastNotes?: ReadonlyMap<string, LastNotes>;
}

export function AddSongDialog({
  isOpen,
  onOpenChange,
  setlist,
  songsNotInSetlist,
  onSongAdded,
  setlists,
  lastVideos,
  lastNotes,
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
  const [activeTab, setActiveTab] = useState<"create" | "existing">("existing");
  // The list has the newest copy, with a chart that was just added or read.
  const selectedSong =
    songs.find((song) => song.id === selectedSongInModal?.id) ?? selectedSongInModal;
  const video = useVideoDraft({ songVideo: selectedSong?.video });
  const { problem, setProblem } = useSaveProblem(Boolean(video.clash));
  /** The link given on the "Create new" tab, whose form knows only the song's own fields. */
  const newSongVideo = useVideoDraft({});

  const readCharts = useReadCharts();
  const { notice } = useSongNotice(selectedSong ?? NO_SONG, addSongForm.key);

  const handleKeyChange = (key: string) => {
    setAddSongForm((prev) => ({ ...prev, key }));

    if (selectedSong) {
      readCharts(pickCharts(selectedSong, key).unread ?? []);
    }
  };

  const resetState = () => {
    setAddSongForm({ songId: "", key: "", notes: "", sectionOrder: [] });
    video.reset();
    newSongVideo.reset();
    setProblem("");
    setSelectedSongInModal(null);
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
    setProblem("");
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
        await onSongAdded(newSong, video.videoChange);
      } catch (error) {
        setProblem(describeSaveError(error, "Couldn't add the song. Try again."));
        return;
      }

      resetState();
      onOpenChange(false);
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
        if (isAddingSong) {
          return;
        }

        if (!open) {
          resetState();
        }
        onOpenChange(open);
      }}
    >
      <DialogContent
        className="w-[calc(100vw-2rem)] max-w-md max-h-[90vh] overflow-y-auto"
        // One way out is enough where there are buttons at the bottom.
        closeProps={{ className: "hidden" }}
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
            <TabsTrigger value="existing" disabled={isAddingSong}>Add existing</TabsTrigger>
            <TabsTrigger value="create" disabled={isAddingSong}>Create new</TabsTrigger>
          </TabsList>

          <TabsContent value="create">
            {!user?.organizationId ? (
              <div className="text-sm text-muted-foreground">
                Join or create a team first, then add songs.
              </div>
            ) : (
              <SongForm
                variant="inline"
                onOpenChange={(open) => {
                  resetState();
                  onOpenChange(open);
                }}
                onSubmit={async (songData, meta) => {
                  setIsAddingSong(true);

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
                      await onSongAdded(newSetlistSong, newSongVideo.videoChange);
                    } catch (error) {
                      setProblem(describeSaveError(error, "Couldn't add the song. Try again."));
                      // The song itself was created, so a second try must add that one rather than create it again.
                      setSelectedSongInModal(created);
                      setAddSongForm({
                        songId: created.id,
                        key,
                        notes: "",
                        sectionOrder: [],
                      });
                      video.reset(newSongVideo.draft);
                      setActiveTab("existing");
                      return;
                    }

                    newSongVideo.reset();
                    onOpenChange(false);
                  } catch (error) {
                    console.error(error);
                    toast.error("Couldn't add the song. Try again.");
                  } finally {
                    setIsAddingSong(false);
                  }
                }}
              >
                <SongVideoField
                  state={newSongVideo}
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
                    setProblem("");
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
                    video.reset();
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
                  <SongVideoField
                    key={selectedSong.id}
                    state={video}
                    songTitle={selectedSong.title}
                    lastVideo={lastVideos?.get(selectedSong.id)}
                  />
                  <FileSection
                    selectedSong={selectedSong}
                    selectedKey={addSongForm.key}
                    onPickKey={handleKeyChange}
                  />
                </div>
              )}
              {selectedSong ? (
                <div className="flex min-w-0 flex-col gap-5">
                  <SongNotesField
                    key={selectedSong.id}
                    value={{ notes: addSongForm.notes, sectionOrder: addSongForm.sectionOrder }}
                    onChange={(songNotes) => setAddSongForm((prev) => ({ ...prev, ...songNotes }))}
                    defaultOrder={selectedSong.defaultSectionOrder}
                    lastNotes={lastNotes?.get(selectedSong.id)}
                  />
                </div>
              ) : null}
            </div>
          </TabsContent>
        </Tabs>

        {activeTab === "existing" && (
          <DialogFooter className="sticky -bottom-5 -mx-5 -mb-5 flex-row flex-wrap justify-end gap-1.5 border-t border-hairline bg-surface-overlay px-5 py-3">
            {problem ? (
              <p role="alert" className="mb-1.5 w-full text-body text-coral">
                {problem}
              </p>
            ) : null}
            <Button
              variant="ghost"
              disabled={isAddingSong}
              onClick={() => {
                resetState();
                onOpenChange(false);
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={handleAddNewSong}
              disabled={
                isAddingSong || Boolean(video.clash) || !selectedSongInModal || !addSongForm.key
              }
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
