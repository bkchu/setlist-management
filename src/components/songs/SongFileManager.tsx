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
import { cn, isImage, isPDF, getFileExtension } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { uploadSongFile } from "@/lib/storage";
import { toast } from "sonner";
import { useGetSignedSongFileUrls } from "@/api/songs/files";
import {
  AVAILABLE_KEYS,
  getAllKeyedFiles,
  KeyedSongFiles,
  MusicalKey,
  Song,
  SongFile,
} from "@/types";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import "@/lib/pdf-worker";

// Kept visible when a long name is cut, so versions and extensions stay readable.
const FILE_NAME_TAIL = 14;

interface SongFileManagerProps {
  song: Song;
  onFilesChange: (keyedFiles: KeyedSongFiles) => Promise<unknown> | void;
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
}: {
  file: SongFile;
  url: string | undefined;
  width: number;
  onReady: (path: string) => void;
  onOpen: () => void;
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
  const allKeyedFiles = useMemo(() => getAllKeyedFiles(song), [song]);

  // First key (in canonical order) that actually has a file. The song page
  // should land on something playable, not an arbitrary "G".
  const firstKeyWithFiles = useMemo(() => {
    for (const key of AVAILABLE_KEYS) {
      const keyFiles = allKeyedFiles[key as keyof typeof allKeyedFiles];
      if (keyFiles && keyFiles.length > 0) {
        return key as string;
      }
    }
    return "G";
  }, [allKeyedFiles]);

  const [selectedKey, setSelectedKey] = useState<string>(firstKeyWithFiles);
  // Open-state intent. `undefined` = follow the default (first file of the
  // key); `null` = the user explicitly collapsed; a string = that path is
  // pinned open. Keeping intent separate from the resolved path lets the
  // chevron tell the truth while still auto-opening on a key switch.
  const [openIntent, setOpenIntent] = useState<string | null | undefined>(
    undefined
  );
  const [isUploading, setIsUploading] = useState(false);
  const [fileToDelete, setFileToDelete] = useState<SongFile | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [fileToMarkUp, setFileToMarkUp] = useState<SongFile | null>(null);
  const { data: inkSummary } = useGetChartInkSummary({
    songFileId: fileToDelete && canHoldInk(fileToDelete.id) ? fileToDelete.id : undefined,
  });
  const inkLoss = describeInkLoss(inkSummary);
  const inkFileIds = useMemo(
    () =>
      Object.values(allKeyedFiles)
        .flat()
        .map((file) => file.id)
        .filter(canHoldInk),
    [allKeyedFiles],
  );
  const markedFileIds = useFilesWithLastingInk(inkFileIds);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewNode, setPreviewNode] = useState<HTMLDivElement | null>(null);
  const [previewWidth, setPreviewWidth] = useState(480);
  const [syncedSongId, setSyncedSongId] = useState(song.id);

  const selectKey = useCallback((key: string) => {
    setSelectedKey(key);
    setOpenIntent(undefined);
  }, []);

  // Keyed on song.id only: tracking firstKeyWithFiles would jump keys when the selected key's last chart is deleted.
  if (syncedSongId !== song.id) {
    setSyncedSongId(song.id);
    setSelectedKey(firstKeyWithFiles);
    setOpenIntent(undefined);
  }

  // The column only mounts while the selected key has files, so the observer follows the node, not a mount-time ref.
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

  // Path -> file across every key. The outgoing chart during a key switch
  // belongs to the previous key, so it can't be resolved from the current
  // key's list alone.
  const fileByPath = useMemo(() => {
    const map = new Map<string, SongFile>();
    Object.values(allKeyedFiles).forEach((files) => {
      (files || []).forEach((file: SongFile) => {
        if (!map.has(file.path)) {
          map.set(file.path, file);
        }
      });
    });
    return map;
  }, [allKeyedFiles]);

  const filePaths = useMemo(
    () => Array.from(fileByPath.keys()),
    [fileByPath]
  );

  const versions = useMemo(() => {
    const versionMap = new Map<string, string | number | undefined>();
    Object.values(allKeyedFiles).forEach((files) => {
      (files || []).forEach((file: SongFile) =>
        versionMap.set(file.path, file.updatedAt)
      );
    });
    return filePaths.map((path) => versionMap.get(path));
  }, [allKeyedFiles, filePaths]);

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

      const updatedKeyedFiles: KeyedSongFiles = {
        ...(song.keyedFiles || {}),
      };
      const key = selectedKey as MusicalKey;
      updatedKeyedFiles[key] = [...(updatedKeyedFiles[key] || []), ...newFiles];

      await Promise.resolve(onFilesChange(updatedKeyedFiles));
      toast.success(`Uploaded ${files.length} file(s) for ${selectedKey}`);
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
      const updatedKeyedFiles: KeyedSongFiles = {
        ...(song.keyedFiles || {}),
      };
      const key = selectedKey as MusicalKey;
      updatedKeyedFiles[key] = (updatedKeyedFiles[key] || []).filter(
        (file) => file.path !== fileToDelete.path
      );

      await Promise.resolve(onFilesChange(updatedKeyedFiles));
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

  const currentFiles =
    allKeyedFiles[selectedKey as keyof typeof allKeyedFiles] || [];

  // Resolve the open path from intent + what's actually in this key. Done in
  // render (not an effect) so a key switch never produces an empty frame:
  // - explicit collapse (null) stays collapsed
  // - a pinned path that still exists stays open
  // - anything else (undefined, or a stale path from another key) opens the
  //   first file of the current key
  const expandedPath =
    openIntent === null
      ? null
      : openIntent && currentFiles.some((file) => file.path === openIntent)
      ? openIntent
      : currentFiles[0]?.path ?? null;

  const toggleExpand = (path: string) => {
    setOpenIntent(expandedPath === path ? null : path);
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
      <div className="flex flex-col gap-4">
                <div className="flex flex-col items-start gap-3">
          <KeyChips
            className="w-full"
            selectedKey={selectedKey}
            onSelect={selectKey}
            chartCounts={countChartsByKey(allKeyedFiles)}
          />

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
                Add for {selectedKey}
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
        {currentFiles.length > 0 ? (
          <div ref={setPreviewNode} className="flex flex-col">
            <div className="border-t border-hairline">
              {currentFiles.map((file) => {
                const isExpanded = expandedPath === file.path;
                const ext = getFileExtension(file.name);
                const typeLabel = isPDF(file.name)
                  ? "PDF"
                  : isImage(file.name)
                  ? "IMG"
                  : ext.toUpperCase() || "FILE";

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
                          {typeLabel}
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
            No files for {selectedKey}.{" "}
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
          musicalKey={selectedKey}
          file={fileToMarkUp}
          onClose={() => setFileToMarkUp(null)}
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
