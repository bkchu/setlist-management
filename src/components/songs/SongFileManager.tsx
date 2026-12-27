import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Document, Page } from "react-pdf";
import { AnimatePresence, motion } from "framer-motion";
import { Loader2Icon, PlusIcon, Trash2Icon } from "lucide-react";
import { useGetChartInkSummary } from "@/api/chart-ink/get";
import { describeInkLoss } from "@/components/charts/ink/ink-copy";
import { canHoldInk } from "@/components/charts/ink/ink-id";
import { InkMarkings } from "@/components/charts/ink/ink-markings";
import {
  useFilesWithLastingInk,
  useLastingMarkings,
} from "@/components/charts/ink/use-chart-ink";
import { ChartMarkupViewer } from "@/components/songs/chart-markup-viewer";
import { Button } from "@/components/ui/button";
import { ChartRow } from "@/components/songs/chart-row";
import { KeyPicker } from "@/components/songs/key-picker";
import { PageKeyDialog } from "@/components/songs/page-key-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn, isImage, isPDF } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { uploadSongFile } from "@/lib/storage";
import { toast } from "sonner";
import { useGetSignedSongFileUrls } from "@/api/songs/files";
import type { SongFileChanges } from "@/api/songs/put";
import { useGetChartReadings } from "@/api/chart-readings/get";
import { ChartChordEditor } from "@/components/charts/chords/chart-chord-editor";
import { ChartNoticeLine } from "@/components/charts/chords/chart-notice-line";
import { ChordLayer } from "@/components/charts/chords/chord-layer";
import { ReadingSweep } from "@/components/charts/chords/reading-sweep";
import {
  isMovable,
  isUnread,
  listCharts,
  listDoubtfulKeys,
  needsKeyAnswer,
} from "@/lib/chords/chart-key";
import { getChartNotice, getFixedReason } from "@/lib/chords/chart-notice";
import { describePreview } from "@/lib/chords/key-steps";
import {
  useFollowReadings,
  useReadAhead,
  useReadCharts,
  useReadingsInProgress,
} from "@/hooks/use-read-charts";
import { useTimedNotice } from "@/hooks/use-timed-notice";
import type { KeyShift } from "@/lib/chords/chord";
import type { ChartChord } from "@/types/chart-reading";
import { Song, SongFile } from "@/types";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import "@/lib/pdf-worker";

interface SongFileManagerProps {
  song: Song;
  /** Rejects when the change was not saved. */
  onFilesChange: (changes: SongFileChanges) => Promise<unknown>;
}

// Renders one file's chart and reports when its asset has actually painted
// (image decoded / first PDF page rendered). The parent uses `onReady` to
// hold the previous chart on screen until this one is fully drawn, so a key
// switch never flashes a blank box.
function FilePreviewContent({
  file,
  url,
  width,
  onReady,
  onOpen,
  chords,
  shift,
  isChanging,
}: {
  file: SongFile;
  url: string | undefined;
  width: number;
  onReady: (path: string) => void;
  onOpen: () => void;
  chords?: ChartChord[];
  shift?: KeyShift;
  /** Its chords are being found so it can go to another key. */
  isChanging: boolean;
}) {
  const hasInlinePreview = isImage(file.name) || isPDF(file.name);
  const markings = useLastingMarkings(
    hasInlinePreview && canHoldInk(file.id) ? file.id : undefined,
    1
  );
  const isReadyWithoutPreview = Boolean(url) && !hasInlinePreview;
  const handleReady = useCallback(
    () => onReady(file.path),
    [onReady, file.path]
  );

  useEffect(() => {
    if (isReadyWithoutPreview) {
      handleReady();
    }
  }, [isReadyWithoutPreview, handleReady]);

  if (!url) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2Icon
          className="h-3.5 w-3.5 animate-spin text-fg-dim"
          strokeWidth={1.75}
        />
      </div>
    );
  }

  if (isImage(file.name)) {
    return (
      <div className="relative h-fit w-fit max-w-full" style={{ maxWidth: width }}>
        <img
          src={url}
          alt={file.name}
          onLoad={handleReady}
          onError={handleReady}
          className="w-auto h-auto max-w-full object-contain rounded-lg border border-hairline shadow-ambient-low bg-surface-base"
        />
        {chords ? <ChordLayer chords={chords} shift={shift} /> : null}
        <InkMarkings strokes={markings} />
        {isChanging ? <ReadingSweep songFileId={file.id} /> : null}
      </div>
    );
  }

  if (isPDF(file.name)) {
    return (
      <div className="rounded-lg border border-hairline shadow-ambient-low bg-surface-base">
        <Document
          file={url}
          onLoadError={handleReady}
          error={
            <p
              className="px-4 py-12 text-center text-label text-fg-muted"
              style={{ width }}
            >
              This PDF could not be shown.{" "}
              <button
                type="button"
                onClick={onOpen}
                className="text-honey hover:underline"
              >
                Open file
              </button>
            </p>
          }
          loading={
            <div
              className="flex items-center justify-center py-12"
              style={{ width }}
            >
              <Loader2Icon
                className="h-3.5 w-3.5 animate-spin text-fg-dim"
                strokeWidth={1.75}
              />
            </div>
          }
        >
          <div className="relative">
            <Page
              pageNumber={1}
              width={width}
              renderTextLayer={false}
              renderAnnotationLayer={false}
              onRenderSuccess={handleReady}
              onRenderError={handleReady}
            />
            {chords ? <ChordLayer chords={chords} shift={shift} /> : null}
            <InkMarkings strokes={markings} />
            {isChanging ? <ReadingSweep songFileId={file.id} /> : null}
          </div>
        </Document>
      </div>
    );
  }

  return (
    <p className="text-center text-label text-fg-muted py-6">
      Preview not available.{" "}
      <button
        type="button"
        onClick={onOpen}
        className="text-honey hover:underline"
      >
        Open file
      </button>
    </p>
  );
}

export function SongFileManager({ song, onFilesChange }: SongFileManagerProps) {
  const { user } = useAuth();
  const charts = useMemo(() => listCharts(song), [song]);
  // The key the open chart is previewed in; unset shows it as it was uploaded.
  const [previewKey, setPreviewKey] = useState<string>();
  // Open-state intent. `undefined` = follow the default (first chart); `null` = the user explicitly collapsed; a string = that path is
  // pinned open. Keeping intent separate from the resolved path lets the
  // chevron tell the truth while still opening another chart when the pinned one is gone.
  const [openIntent, setOpenIntent] = useState<string | null | undefined>(
    undefined
  );
  const [isUploading, setIsUploading] = useState(false);
  const [fileToDelete, setFileToDelete] = useState<SongFile | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [fileToMarkUp, setFileToMarkUp] = useState<SongFile | null>(null);
  // Held by path, so the checking screen follows the chart as its chords are answered.
  const [pathToCheck, setPathToCheck] = useState<string | null>(null);
  const fileToCheck = charts.find((file) => file.path === pathToCheck);
  // Held by path too, or a reading that ends meanwhile would go unnoticed and a wrong key would be saved without a word.
  const [pathToSetKey, setPathToSetKey] = useState<string | null>(null);
  const fileToSetKey = charts.find((file) => file.path === pathToSetKey);
  const [pathToCheckNext, setPathToCheckNext] = useState<string | null>(null);
  const { data: inkSummary } = useGetChartInkSummary({
    songFileId: fileToDelete && canHoldInk(fileToDelete.id) ? fileToDelete.id : undefined,
  });
  const inkLoss = describeInkLoss(inkSummary);
  const inkFileIds = useMemo(
    () => charts.map((file) => file.id).filter(canHoldInk),
    [charts],
  );
  const markedFileIds = useFilesWithLastingInk(inkFileIds);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewNode, setPreviewNode] = useState<HTMLDivElement | null>(null);
  const [previewWidth, setPreviewWidth] = useState(480);
  const [syncedSongId, setSyncedSongId] = useState(song.id);

  if (syncedSongId !== song.id) {
    setSyncedSongId(song.id);
    setPreviewKey(undefined);
    setOpenIntent(undefined);
  }

  // The column only mounts while the song has charts, so the observer follows the node, not a mount-time ref.
  useEffect(() => {
    if (!previewNode || typeof ResizeObserver === "undefined") {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 480;
      setPreviewWidth(Math.max(280, Math.min(Math.round(width) - 32, 560)));
    });

    observer.observe(previewNode);
    return () => observer.disconnect();
  }, [previewNode]);

  const fileByPath = useMemo(
    () => new Map(charts.map((file) => [file.path, file])),
    [charts]
  );
  const filePaths = useMemo(() => charts.map((file) => file.path), [charts]);
  const versions = useMemo(() => charts.map((file) => file.updatedAt), [charts]);

  const { urlsByPath } = useGetSignedSongFileUrls({
    paths: filePaths,
    versions,
  });

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileOpen = useCallback(
    (path: string) => {
      const url = urlsByPath[path];
      if (url) {
        window.open(url, "_blank");
      }
    },
    [urlsByPath]
  );

  const handleFileUpload = async (
    eventArgs: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = eventArgs.target.files;

    if (!files || !user) {
      return;
    }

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
          name: file.name,
          path: filePath,
          type: file.type,
          size: file.size,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }

      await onFilesChange({
        addFiles: newFiles.map((file) => ({ file })),
      });
      setPreviewKey(undefined);
      setOpenIntent(newFiles[0]?.path);
      toast.success(newFiles.length === 1 ? "Chart uploaded" : "Charts uploaded");
    } catch (error) {
      console.error(error);
      toast.error("Couldn't upload the chart. Try again.");
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!fileToDelete) {
      return;
    }

    setIsDeleting(true);

    try {
      await onFilesChange({ removeFilePaths: [fileToDelete.path] });
      setOpenIntent(undefined);
      toast.success("Chart removed");
    } catch (error) {
      console.error(error);
      toast.error("Couldn't remove the chart. Try again.");
    } finally {
      setIsDeleting(false);
      setFileToDelete(null);
    }
  };

  // Resolved in render, not in an effect, so removing or adding a chart never leaves an empty frame.
  const expandedPath =
    openIntent === null
      ? null
      : openIntent && fileByPath.has(openIntent)
      ? openIntent
      : charts[0]?.path ?? null;
  const openedFile = expandedPath ? fileByPath.get(expandedPath) : undefined;
  const readCharts = useReadCharts();
  const inProgress = useReadingsInProgress();
  const isBeingRead = (file: SongFile) =>
    file.reading?.status === "reading" ||
    inProgress.some(({ songFileId }) => songFileId === file.id);
  const { readingsByFileId, isFetching: isFetchingChords } = useGetChartReadings({
    songFileIds: charts.flatMap((file) => (file.reading ? [file.id] : [])),
  });

  useReadAhead(
    useMemo(
      () => (openedFile && isUnread(openedFile) && !openedFile.reading ? [openedFile] : []),
      [openedFile]
    )
  );
  useFollowReadings(charts);

  const toggleExpand = (path: string) => {
    setPreviewKey(undefined);
    setOpenIntent(expandedPath === path ? null : path);
  };

  /** Shows the song in a key: a chart that was uploaded in it, else the open chart moved to it. */
  const handlePreviewKey = (key: string) => {
    const uploaded = charts.find((file) => file.musicalKey === key);
    const shown = openedFile ?? charts[0];

    if (uploaded && uploaded !== shown && shown?.musicalKey !== key) {
      setPreviewKey(undefined);
      setOpenIntent(uploaded.path);
      return;
    }

    setPreviewKey(key);
    setOpenIntent(shown?.path);

    if (shown && shown.musicalKey !== key && isUnread(shown)) {
      readCharts([shown]);
    }
  };

  const getShift = (file: SongFile) =>
    previewKey &&
    file.musicalKey &&
    previewKey !== file.musicalKey &&
    file === openedFile &&
    isMovable(file)
      ? { from: file.musicalKey, to: previewKey }
      : undefined;

  const uploadedKeys = charts.flatMap((file) => file.musicalKey ?? []);
  const fixedReason = getFixedReason(openedFile ? [openedFile] : charts, uploadedKeys);
  const askedKey = previewKey ?? openedFile?.musicalKey ?? "";
  const hasLoadFailed =
    Boolean(openedFile?.reading) &&
    !isFetchingChords &&
    !readingsByFileId.has(openedFile?.id ?? "");
  const notice = useTimedNotice(
    openedFile
      ? getChartNotice({
          chart: openedFile,
          askedKey: previewKey,
          isReading: isBeingRead(openedFile),
          hasLoadFailed,
        })
      : undefined,
    openedFile?.id,
  );
  // A change that did not work must not look like one that did.
  const isStuck =
    askedKey !== openedFile?.musicalKey &&
    Boolean(openedFile) &&
    !notice?.wait &&
    (hasLoadFailed || !isMovable(openedFile as SongFile));
  const shownKey = isStuck ? openedFile?.musicalKey ?? "" : askedKey;
  const isAtOriginal = shownKey === openedFile?.musicalKey;
  // Waiting is said beside the key, so the chart does not move when it is over.
  const openNotice = notice?.wait || fixedReason ? undefined : notice;

  /** Says what the shown key is, or what it is waiting for. */
  const getKeyDetail = () => {
    if (notice?.wait) {
      return notice.text;
    }

    if (openedFile && needsKeyAnswer(openedFile)) {
      return "First, set the key this chart is written in.";
    }

    if (!shownKey) {
      if (openedFile && isBeingRead(openedFile)) {
        return "Finding its key, about 12 seconds.";
      }

      return openedFile?.reading?.status === "failed"
        ? "Tap a key to try again."
        : "Tap a key to see the chart in it.";
    }

    if (isStuck) {
      return `The chart is still in ${shownKey}.`;
    }

    return isAtOriginal
      ? `Written in ${shownKey}. Tap another key to see the chart in it.`
      : [describePreview(openedFile?.musicalKey, shownKey), "Only a preview."]
          .filter(Boolean)
          .join(" ");
  };

  // Deferred swap: `displayedPath` is the chart currently painted on screen;
  // when `expandedPath` changes the next chart loads in its own hidden layer
  // and is promoted once it reports ready, so the old chart is never torn
  // down into a blank frame.
  const [displayedPath, setDisplayedPath] = useState<string | null>(
    expandedPath
  );

  useEffect(() => {
    if (expandedPath === null) {
      setDisplayedPath(null);
      return;
    }
    // First-ever open (nothing on screen yet): show immediately.
    if (displayedPath === null) {
      setDisplayedPath(expandedPath);
    }
  }, [expandedPath, displayedPath]);

  const handleLayerReady = useCallback((readyPath: string) => {
    setDisplayedPath(readyPath);
  }, []);

  const displayedFile = displayedPath
    ? fileByPath.get(displayedPath)
    : undefined;
  const pendingFile =
    expandedPath && expandedPath !== displayedPath
      ? fileByPath.get(expandedPath)
      : undefined;
  const previewLayers = [displayedFile, pendingFile].filter(
    (file): file is SongFile => file !== undefined
  );

  return (
    <>
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-label uppercase tracking-wide text-fg-muted">Charts</h2>
          <Button
            variant="outline"
            className="h-11"
            onClick={handleUploadClick}
            disabled={isUploading}
          >
            {isUploading ? (
              <>
                <Loader2Icon
                  className="h-3 w-3 animate-spin"
                  strokeWidth={1.75}
                />
                Uploading
              </>
            ) : (
              <>
                <PlusIcon className="h-3 w-3" strokeWidth={1.75} />
                Add chart
              </>
            )}
          </Button>

          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            multiple
            accept=".pdf,.jpg,.jpeg,.png"
            onChange={handleFileUpload}
            disabled={isUploading}
          />
        </div>

        {charts.length > 0 ? (
          <div ref={setPreviewNode} className="flex flex-col">
            <div className="border-t border-hairline">
              {charts.map((file) => (
                <ChartRow
                  key={file.path}
                  file={file}
                  isOpen={expandedPath === file.path}
                  isReading={isBeingRead(file)}
                  hasMarkings={markedFileIds.has(file.id)}
                  onToggle={() => toggleExpand(file.path)}
                  onMarkUp={() => setFileToMarkUp(file)}
                  onOpenInTab={() => handleFileOpen(file.path)}
                  onCheckChords={() => {
                    // Chords without a key could never be moved, so the key comes first.
                    if (file.musicalKey) {
                      setPathToCheck(file.path);
                    } else {
                      setPathToCheckNext(file.path);
                      setPathToSetKey(file.path);
                    }
                  }}
                  onSetKey={() => setPathToSetKey(file.path)}
                  onDelete={() => setFileToDelete(file)}
                />
              ))}
            </div>

            {fixedReason ? (
              <div className="flex min-h-11 flex-wrap items-center justify-between gap-3 py-2">
                <p className="text-body text-fg">{fixedReason}</p>
                {openedFile && !openedFile.musicalKey ? (
                  <Button
                    variant="outline"
                    className="h-11"
                    onClick={() => setPathToSetKey(openedFile.path)}
                  >
                    Set key
                  </Button>
                ) : null}
              </div>
            ) : (
              <KeyPicker
                className="py-3"
                // The key on the page is just what nobody is sure of.
                selectedKey={openedFile && needsKeyAnswer(openedFile) ? "" : shownKey}
                onSelect={handlePreviewKey}
                uploadedKeys={uploadedKeys}
                doubtfulKeys={openedFile ? listDoubtfulKeys(openedFile) : []}
                detail={getKeyDetail()}
                isWaiting={Boolean(notice?.wait)}
              />
            )}

            {/* Single fixed-height preview frame. Height never changes with
                content (internal scroll), so there is zero layout shift on a
                key switch. The incoming chart is opaque and stacked on top of
                the outgoing one: it occludes rather than blends, so two
                different charts are never visible at once. */}
            <AnimatePresence initial={false}>
              {expandedPath ? (
                <motion.div
                  key="preview-frame"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16, ease: [0.25, 1, 0.5, 1] }}
                  className="relative bg-surface-sunken overflow-hidden"
                >
                  <div
                    className="relative"
                    style={{ height: "clamp(360px, 62vh, 720px)" }}
                  >
                    {displayedFile ? null : (
                      <div className="flex items-center justify-center h-full">
                        <Loader2Icon
                          className="h-3.5 w-3.5 animate-spin text-fg-dim"
                          strokeWidth={1.75}
                        />
                      </div>
                    )}

                    {/* Keyed by path so promoting the incoming chart flips visibility without remounting its PDF. */}
                    {previewLayers.map((file) => (
                      <div
                        key={file.path}
                        className={cn(
                          "absolute inset-0 overflow-y-auto bg-surface-sunken",
                          file.path !== displayedPath && "invisible"
                        )}
                      >
                        <div
                          className={cn(
                            "flex min-h-full justify-center px-3 py-4",
                            openNotice && "pt-20"
                          )}
                        >
                          <FilePreviewContent
                            file={file}
                            url={urlsByPath[file.path]}
                            width={previewWidth}
                            onReady={handleLayerReady}
                            onOpen={() => handleFileOpen(file.path)}
                            // While its key is in doubt a chart stays untouched.
                            chords={
                              isMovable(file)
                                ? readingsByFileId.get(file.id)?.pages[0]?.chords
                                : undefined
                            }
                            shift={getShift(file)}
                            isChanging={file === openedFile && Boolean(notice?.wait)}
                          />
                        </div>
                      </div>
                    ))}

                    {openNotice && openedFile ? (
                      <ChartNoticeLine
                        className="absolute inset-x-0 top-0 border-b border-hairline bg-surface-overlay px-3 py-1.5"
                        notice={openNotice}
                        chart={openedFile}
                        unread={[openedFile]}
                        onCheck={() => setPathToCheck(openedFile.path)}
                        onPickPageKey={() => setPathToSetKey(openedFile.path)}
                      />
                    ) : null}
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        ) : (
          <p className="text-body text-fg-muted py-2">
            No charts yet.{" "}
            <button
              type="button"
              onClick={handleUploadClick}
              disabled={isUploading}
              className="text-honey hover:underline"
            >
              Upload a PDF or photo
            </button>{" "}
            to see this song in any key.
          </p>
        )}
      </div>

      {fileToMarkUp ? (
        <ChartMarkupViewer
          song={song}
          file={fileToMarkUp}
          onClose={() => setFileToMarkUp(null)}
        />
      ) : null}

      {fileToCheck && urlsByPath[fileToCheck.path] ? (
        <ChartChordEditor
          file={fileToCheck}
          url={urlsByPath[fileToCheck.path] as string}
          shift={getShift(fileToCheck)}
          songTitle={song.title}
          onClose={() => setPathToCheck(null)}
        />
      ) : null}

      {fileToSetKey ? (
        <PageKeyDialog
          file={fileToSetKey}
          onSaved={() => setPathToCheck(pathToCheckNext)}
          onClose={() => {
            setPathToSetKey(null);
            setPathToCheckNext(null);
          }}
        />
      ) : null}

      <AlertDialog
        open={!!fileToDelete}
        onOpenChange={(open) => !open && setFileToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this chart?</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="text-fg">{fileToDelete?.name}</span> will be gone
              for the whole team. This can't be undone.{inkLoss ? ` ${inkLoss}` : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              disabled={isDeleting}
            >
              {isDeleting ? (
                <>
                  <Loader2Icon
                    className="h-3 w-3 animate-spin"
                    strokeWidth={1.75}
                  />
                  Removing
                </>
              ) : (
                <>
                  <Trash2Icon className="h-3 w-3" strokeWidth={1.75} />
                  Remove chart
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
