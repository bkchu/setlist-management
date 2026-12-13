import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronDownIcon,
  ExternalLinkIcon,
  Loader2Icon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { supabase } from "@/lib/supabase";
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

pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.js`;

interface SongFileManagerProps {
  song: Song;
  onFilesChange: (keyedFiles: KeyedSongFiles) => Promise<unknown> | void;
}

function sanitizeFileName(fileName: string): string {
  return fileName
    .replace(/[^a-zA-Z0-9.-]/g, "_")
    .replace(/_+/g, "_")
    .toLowerCase();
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
  onReady: () => void;
  onOpen: () => void;
}) {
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
      <img
        src={url}
        alt={file.name}
        onLoad={onReady}
        onError={onReady}
        style={{ maxWidth: width }}
        className="w-auto h-auto max-w-full object-contain rounded-lg border border-hairline shadow-ambient-low bg-surface-base"
      />
    );
  }

  if (isPDF(file.name)) {
    return (
      <div className="rounded-lg border border-hairline shadow-ambient-low bg-surface-base">
        <Document
          file={url}
          onLoadError={onReady}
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
          <Page
            pageNumber={1}
            width={width}
            renderTextLayer={false}
            renderAnnotationLayer={false}
            onRenderSuccess={onReady}
            onRenderError={onReady}
          />
        </Document>
      </div>
    );
  }

  // No inline preview for this type: surface a ready frame immediately so the
  // swap still completes instead of holding the old chart forever.
  onReady();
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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const [previewWidth, setPreviewWidth] = useState(480);

  const selectKey = useCallback((key: string) => {
    setSelectedKey(key);
    setOpenIntent(undefined);
  }, []);

  // Keep the selected key in sync when navigating between songs, and reset
  // open intent so the new song opens its first chart.
  useEffect(() => {
    setSelectedKey(firstKeyWithFiles);
    setOpenIntent(undefined);
  }, [firstKeyWithFiles, song.id]);

  // Measure the preview column once so the PDF/image renders at a
  // comfortable, responsive width. The observer reacts to resizes itself,
  // so it never needs to re-subscribe.
  useEffect(() => {
    const node = previewRef.current;

    if (!node || typeof ResizeObserver === "undefined") {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 480;
      setPreviewWidth(Math.max(280, Math.min(Math.round(width) - 32, 560)));
    });

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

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
        const timestamp = Date.now();
        const sanitizedName = sanitizeFileName(file.name);
        const fileName = `${timestamp}-${sanitizedName}`;
        const filePath = `${user.organizationId}/${fileName}`;

        const { error: uploadError } = await supabase.storage
          .from("song-files")
          .upload(filePath, file);

        if (uploadError) {
          throw uploadError;
        }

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
      const { error } = await supabase.storage
        .from("song-files")
        .remove([fileToDelete.path]);

      if (error) {
        throw error;
      }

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
  // when `expandedPath` changes we load the next chart underneath (hidden)
  // and only promote it once it reports ready, so the old chart is never
  // torn down into a blank frame.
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

  const handlePendingReady = useCallback(
    (readyPath: string) => {
      setDisplayedPath((prev) => (prev === readyPath ? prev : readyPath));
    },
    []
  );

  const displayedFile = displayedPath
    ? fileByPath.get(displayedPath)
    : undefined;
  const pendingFile =
    expandedPath && expandedPath !== displayedPath
      ? fileByPath.get(expandedPath)
      : undefined;

  return (
    <>
      <div className="flex flex-col gap-4">
        {/* Toolbar: key picker (left) + upload (right) */}
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex flex-wrap gap-1">
            {AVAILABLE_KEYS.map((key) => {
              const fileCount =
                allKeyedFiles[key as keyof typeof allKeyedFiles]?.length || 0;
              const hasFiles = fileCount > 0;
              const isSelected = selectedKey === key;

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => selectKey(key)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-sm border px-2 py-1",
                    "font-mono text-label transition-colors duration-fast ease-out-quart",
                    "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base",
                    isSelected
                      ? "border-honey text-honey bg-honey-soft"
                      : hasFiles
                      ? "border-hairline-strong text-fg hover:bg-surface-elevated"
                      : "border-hairline text-fg-dim hover:text-fg-muted hover:bg-surface-elevated"
                  )}
                >
                  <span>{key}</span>
                  {hasFiles ? (
                    <span
                      className={cn(
                        "text-label opacity-70",
                        isSelected ? "text-honey" : "text-fg-dim"
                      )}
                    >
                      {fileCount}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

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
          <div ref={previewRef} className="flex flex-col">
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
                        <span className="truncate text-body text-fg">
                          {file.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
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
                          className="opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity"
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
                    className="overflow-y-auto"
                    style={{ height: "clamp(360px, 62vh, 720px)" }}
                  >
                    {displayedFile ? (
                      <div className="flex justify-center px-3 py-4 min-h-full">
                        <FilePreviewContent
                          key={displayedFile.path}
                          file={displayedFile}
                          url={urlsByPath[displayedFile.path]}
                          width={previewWidth}
                          onReady={() => {}}
                          onOpen={() => handleFileOpen(displayedFile.path)}
                        />
                      </div>
                    ) : (
                      <div className="flex items-center justify-center h-full">
                        <Loader2Icon
                          className="h-3.5 w-3.5 animate-spin text-fg-dim"
                          strokeWidth={1.75}
                        />
                      </div>
                    )}
                  </div>

                  {/* Incoming chart: loads hidden underneath, then fades up
                      opaque over the old one. `onReady` promotes it to the
                      displayed layer once it has actually painted. */}
                  <AnimatePresence>
                    {pendingFile ? (
                      <motion.div
                        key={pendingFile.path}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{
                          duration: 0.2,
                          ease: [0.25, 1, 0.5, 1],
                        }}
                        className="absolute inset-0 overflow-y-auto bg-surface-sunken"
                      >
                        <div className="flex justify-center px-3 py-4 min-h-full">
                          <FilePreviewContent
                            file={pendingFile}
                            url={urlsByPath[pendingFile.path]}
                            width={previewWidth}
                            onReady={() =>
                              handlePendingReady(pendingFile.path)
                            }
                            onOpen={() => handleFileOpen(pendingFile.path)}
                          />
                        </div>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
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
              song. This cannot be undone.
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
