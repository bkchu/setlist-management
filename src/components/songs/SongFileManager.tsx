import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Document, Page } from "react-pdf";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronDownIcon,
  ExternalLinkIcon,
  Loader2Icon,
  PenLineIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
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
import { KeyChips, countChartsByKey } from "@/components/songs/key-chips";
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
import { ChartReadingStatus } from "@/components/charts/chords/chart-reading-status";
import { ChordLayer } from "@/components/charts/chords/chord-layer";
import { describeFixedKey, describeReadingForKey } from "@/lib/chords/chart-copy";
import { canChangeKey, isUnread, listCharts } from "@/lib/chords/chart-key";
import { useReadCharts, useReadingChartIds } from "@/hooks/use-read-charts";
import type { KeyShift } from "@/lib/chords/chord";
import type { ChartChord } from "@/types/chart-reading";
import { Song, SongFile } from "@/types";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import "@/lib/pdf-worker";

// Kept visible when a long name is cut, so versions and extensions stay readable.
const FILE_NAME_TAIL = 14;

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
}: {
  file: SongFile;
  url: string | undefined;
  width: number;
  onReady: (path: string) => void;
  onOpen: () => void;
  chords?: ChartChord[];
  shift?: KeyShift;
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
      toast.error("Missing organization");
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
      toast.error("Upload failed");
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
      toast.success("File removed");
    } catch (error) {
      console.error(error);
      toast.error("Couldn't remove file");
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
  const isMovable = openedFile?.reading?.status === "ready" && Boolean(openedFile.musicalKey);
  const readCharts = useReadCharts();
  const readingIds = useReadingChartIds();
  const isReading =
    openedFile?.reading?.status === "reading" || readingIds.includes(openedFile?.id ?? "");
  const canShowAnyKey = isMovable || isReading || (openedFile ? isUnread(openedFile) : false);
  const { readingsByFileId } = useGetChartReadings({
    songFileIds: charts.flatMap((file) => (file.reading ? [file.id] : [])),
  });

  const toggleExpand = (path: string) => {
    setPreviewKey(undefined);
    setOpenIntent(expandedPath === path ? null : path);
  };

  const findChartIn = (key: string) => charts.find((file) => file.musicalKey === key);

  /** Shows the song in a key: a chart that was uploaded in it, else the open chart moved to it. */
  const handlePreviewKey = (key: string) => {
    const uploaded = findChartIn(key);

    if (openedFile?.musicalKey === key || !uploaded) {
      setPreviewKey(key);

      if (openedFile && openedFile.musicalKey !== key && isUnread(openedFile)) {
        readCharts([openedFile]);
      }
    } else {
      setPreviewKey(undefined);
      setOpenIntent(uploaded.path);
    }
  };

  const getShift = (file: SongFile) =>
    previewKey && file.musicalKey && previewKey !== file.musicalKey && file === openedFile
      ? { from: file.musicalKey, to: previewKey }
      : undefined;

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
      <div className="flex flex-col gap-4">
        <div className="flex flex-col items-start gap-3">
          {canChangeKey(song) ? (
            <div className="flex w-full flex-col gap-1.5">
              <KeyChips
                className="w-full"
                selectedKey={(canShowAnyKey ? previewKey : undefined) ?? openedFile?.musicalKey ?? ""}
                onSelect={handlePreviewKey}
                chartCounts={countChartsByKey(song.keyedFiles)}
                isKeyDisabled={(key) => !canShowAnyKey && !findChartIn(key)}
              />
              <p className="text-label text-fg-dim">
                {isReading && previewKey
                  ? describeReadingForKey(previewKey)
                  : canShowAnyKey
                  ? "Tap a key to see the chart in it. A dot marks the keys a chart was uploaded in."
                  : openedFile
                    ? describeFixedKey(openedFile, "song")
                    : "Open a chart to see it in other keys."}
              </p>
            </div>
          ) : null}

          <Button
            variant="outline"
            size="sm"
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

        {/* File rows: hairline-divided headers. The chart for the open row
            renders once in a single fixed-height preview frame below, so
            switching keys swaps content in place with no layout jump. */}
        {charts.length > 0 ? (
          <div ref={setPreviewNode} className="flex flex-col">
            <div className="border-t border-hairline">
              {charts.map((file) => {
                const isExpanded = expandedPath === file.path;
                return (
                  <div
                    key={file.path}
                    className={cn(
                      "relative border-b border-hairline transition-colors duration-fast ease-out-quart",
                      isExpanded && "bg-surface-elevated"
                    )}
                  >
                    {isExpanded ? (
                      <span
                        aria-hidden
                        className="absolute left-0 top-0 bottom-0 w-px bg-honey"
                      />
                    ) : null}

                    <div
                      className="group flex items-center justify-between gap-2 px-3 py-2.5 cursor-pointer hover:bg-surface-elevated transition-colors duration-fast ease-out-quart"
                      onClick={() => toggleExpand(file.path)}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ChevronDownIcon
                          className={cn(
                            "h-3.5 w-3.5 shrink-0 transition-transform duration-fast ease-out-quart",
                            isExpanded
                              ? "rotate-0 text-honey"
                              : "-rotate-90 text-fg-dim"
                          )}
                          strokeWidth={1.75}
                        />
                        <span className="inline-flex items-center rounded-sm border border-hairline px-1.5 py-0.5 font-mono text-label text-fg-muted shrink-0">
                          {file.musicalKey ?? "No key"}
                        </span>
                        <span
                          title={file.name}
                          className="flex min-w-0 text-body text-fg"
                        >
                          <span className="truncate">
                            {file.name.slice(0, -FILE_NAME_TAIL)}
                          </span>
                          <span className="shrink-0 whitespace-pre">
                            {file.name.slice(-FILE_NAME_TAIL)}
                          </span>
                        </span>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        {isPDF(file.name) || isImage(file.name) ? (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={(eventArgs) => {
                              eventArgs.stopPropagation();
                              setFileToMarkUp(file);
                            }}
                            aria-label={
                              markedFileIds.has(file.id) ? "View markings" : "Mark up file"
                            }
                            className={markedFileIds.has(file.id) ? "text-honey" : undefined}
                          >
                            <PenLineIcon className="h-3 w-3" strokeWidth={1.75} />
                          </Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={(eventArgs) => {
                            eventArgs.stopPropagation();
                            handleFileOpen(file.path);
                          }}
                          aria-label="Open file in new tab"
                        >
                          <ExternalLinkIcon
                            className="h-3 w-3"
                            strokeWidth={1.75}
                          />
                        </Button>
                        <Button
                          variant="destructive"
                          size="icon-sm"
                          className="mouse:opacity-0 mouse:group-hover:opacity-100 mouse:focus-visible:opacity-100 transition-opacity"
                          onClick={(eventArgs) => {
                            eventArgs.stopPropagation();
                            setFileToDelete(file);
                          }}
                          aria-label="Delete file"
                        >
                          <Trash2Icon className="h-3 w-3" strokeWidth={1.75} />
                        </Button>
                      </div>
                    </div>
                    <ChartReadingStatus file={file} onCheck={() => setPathToCheck(file.path)} />
                  </div>
                );
              })}
            </div>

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
                        <div className="flex justify-center px-3 py-4 min-h-full">
                          <FilePreviewContent
                            file={file}
                            url={urlsByPath[file.path]}
                            width={previewWidth}
                            onReady={handleLayerReady}
                            onOpen={() => handleFileOpen(file.path)}
                            chords={readingsByFileId.get(file.id)?.pages[0]?.chords}
                            shift={getShift(file)}
                          />
                        </div>
                      </div>
                    ))}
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
              Upload one
            </button>
            .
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
          onClose={() => setPathToCheck(null)}
        />
      ) : null}

      <AlertDialog
        open={!!fileToDelete}
        onOpenChange={(open) => !open && setFileToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove file?</AlertDialogTitle>
            <AlertDialogDescription>
              Permanently delete{" "}
              <span className="text-fg">{fileToDelete?.name}</span> from this
              song. This cannot be undone.{inkLoss ? ` ${inkLoss}` : null}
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
                  Remove
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
