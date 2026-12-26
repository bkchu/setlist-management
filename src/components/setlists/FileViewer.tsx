import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Music2Icon, PenLineIcon } from "lucide-react";
import { Document, Page } from "react-pdf";
import useEmblaCarousel from "embla-carousel-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SlideItem } from "@/types";
import { cn } from "@/lib/utils";
import { NotesBar } from "./notes-bar";
import { useGetSetInkOnOtherCharts } from "@/api/chart-ink/get";
import { describeSetInkElsewhere } from "@/components/charts/ink/ink-copy";
import {
  hasSeenPen as readHasSeenPen,
  markPenSeen,
  readFingerDraws,
  readInkSettings,
  saveFingerDraws,
  saveInkSettings,
} from "@/components/charts/ink/ink-device";
import { canHoldInk } from "@/components/charts/ink/ink-id";
import { isStylusTouch } from "@/components/charts/ink/ink-input";
import { ChordLayer } from "@/components/charts/chords/chord-layer";
import {
  getKeyMessage,
  hasDrawnChords,
} from "@/components/charts/chords/viewer-key-message";
import { ViewerKeys } from "@/components/charts/chords/viewer-keys";
import { describeFixedKey } from "@/lib/chords/chart-copy";
import { InkLayer } from "@/components/charts/ink/ink-layer";
import { InkToolbar } from "@/components/charts/ink/ink-toolbar";
import type { InkPageRef, InkSettings } from "@/components/charts/ink/ink-types";
import { useChartInk } from "@/components/charts/ink/use-chart-ink";
import { HomeScreenHint } from "@/components/charts/home-screen-hint";
import { CHART_BOTTOM_INSET, useChartZoom } from "@/components/charts/ink/use-chart-zoom";
import { usePenTap } from "@/components/charts/ink/use-pen-tap";
import "@/lib/pdf-worker";

interface FileViewerProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  slides: SlideItem[];
  initialSlide?: number;
  onPdfPageCountDiscovered?: (path: string, numPages: number) => void;
  onSaveNotes?: (songId: string, notes: string) => void;
  /** Ink drawn in the viewer belongs to this setlist; without it, ink stays on the chart. */
  setlistId?: string;
  /** Lets the person pick the key they see; without it the viewer has no key button. */
  keys?: ViewerKeyControls;
}

type ViewerKeyControls = {
  /** The key the team plays each song in, by song id. */
  teamKeys: Record<string, string>;
  /** Gets no key to go back to the team's. */
  onPickKey: (songId: string, key: string | undefined) => void;
  /** What to say, once, about team keys that changed since the person last looked. */
  changeNotices: ReadonlyMap<string, string>;
  /** Called when a song's chart is on screen. */
  onSongShown: (songId: string) => void;
};

const ZOOM_CONTENT =
  "relative h-fit w-fit max-w-full origin-top-left data-zoom-eased:transition-transform data-zoom-eased:duration-fast data-zoom-eased:ease-out-quart motion-reduce:data-zoom-eased:transition-none";

/** Names the chart page a slide shows; an image chart is page 1. */
function toInkPage(slide: SlideItem): InkPageRef {
  return { songFileId: slide.id, page: slide.pageNumber ?? 1 };
}

/** Finds where the page someone was reading went after the slides changed: the same page, else the same song, else the nearest slide. */
function findSlideIndex(
  slides: SlideItem[],
  reading: Pick<SlideItem, "key" | "song_id"> | undefined,
  fallbackIndex: number,
): number {
  const samePage = slides.findIndex((slide) => slide.key === reading?.key);

  if (samePage !== -1) {
    return samePage;
  }

  const sameSong = slides.findIndex((slide) => slide.song_id === reading?.song_id);

  return sameSong !== -1 ? sameSong : Math.max(0, Math.min(fallbackIndex, slides.length - 1));
}

export function FileViewer({
  isOpen,
  onOpenChange,
  slides,
  initialSlide = 0,
  onPdfPageCountDiscovered,
  setlistId,
  keys,
}: FileViewerProps) {
  const inkFileIds = useMemo(
    () => [...new Set(slides.map((slide) => slide.id).filter(canHoldInk))].sort(),
    [slides],
  );
  const ink = useChartInk({ setlistId, songFileIds: inkFileIds, isOpen });
  const { data: setInkOnOtherCharts } = useGetSetInkOnOtherCharts({
    setlistId,
    songFileIds: inkFileIds,
    isEnabled: isOpen,
  });
  const penTap = usePenTap();
  const [isLastingInk, setIsLastingInk] = useState(!setlistId);
  const activeSetlistId = isLastingInk ? undefined : setlistId;
  const [inkSettings, setInkSettings] = useState<InkSettings>(readInkSettings);
  const [isToolbarOpen, setIsToolbarOpen] = useState(false);
  const [isInkHidden, setIsInkHidden] = useState(false);
  const [strokeCount, setStrokeCount] = useState(0);
  const [hasSeenPen, setHasSeenPen] = useState(readHasSeenPen);
  // Once a pen has been used on this device, fingers keep swiping pages even with the toolbar open.
  const [isFingerDrawingOn, setIsFingerDrawingOn] = useState(readFingerDraws);
  const fingerDraws = isToolbarOpen && !isInkHidden && (!hasSeenPen || isFingerDrawingOn);
  const fingerDrawsRef = useRef(fingerDraws);

  fingerDrawsRef.current = fingerDraws;

  /** Applies a tool, size or color change and remembers it on this device. */
  const handleInkSettingsChange = useCallback((settings: InkSettings) => {
    setInkSettings(settings);
    saveInkSettings(settings);
  }, []);

  const holdsSwipeRef = useRef<(eventArgs: MouseEvent | TouchEvent) => boolean>(() => false);

  const handlePenSeen = useCallback(() => {
    markPenSeen();
    setHasSeenPen(true);
    setIsToolbarOpen(true);
  }, []);

  const [emblaRef, emblaApi] = useEmblaCarousel({
    loop: false,
    align: "center",
    startIndex: initialSlide,
    watchDrag: (_emblaApi, eventArgs) =>
      !fingerDrawsRef.current &&
      !holdsSwipeRef.current(eventArgs) &&
      !("touches" in eventArgs && isStylusTouch(eventArgs)),
  });
  const [currentSlideIndex, setCurrentSlideIndex] = useState(initialSlide);
  const zoom = useChartZoom({
    root: emblaApi?.rootNode(),
    slideIndex: currentSlideIndex,
    fingerDrawsRef,
  });

  holdsSwipeRef.current = zoom.holdsSwipe;
  const dialogContentRef = useRef<HTMLDivElement>(null);
  const carouselContainerRef = useRef<HTMLDivElement>(null);
  const [containerDimensions, setContainerDimensions] = useState({
    width: 0,
    height: 0,
  });

  // Use slides directly - expansion is handled by the hook
  const currentSlide = slides[currentSlideIndex];

  const [isKeyPanelOpen, setIsKeyPanelOpen] = useState(false);
  const [originalSongId, setOriginalSongId] = useState<string>();
  const [shownNotice, setShownNotice] = useState<{ songId: string; text: string }>();
  const currentSongId = currentSlide?.song_id;
  const currentNotice = currentSongId ? keys?.changeNotices.get(currentSongId) : undefined;
  const onSongShown = keys?.onSongShown;

  // The page forgets a notice once its chart is on screen, so the viewer holds on to it while that chart stays up.
  useEffect(() => {
    if (!isOpen || !currentSongId || !onSongShown) {
      return;
    }

    if (currentNotice) {
      setShownNotice({ songId: currentSongId, text: currentNotice });
    }

    onSongShown(currentSongId);
  }, [isOpen, currentSongId, currentNotice, onSongShown]);

  useEffect(() => {
    setIsKeyPanelOpen(false);
    setOriginalSongId(undefined);
    setShownNotice((notice) => (notice?.songId === currentSongId ? notice : undefined));
  }, [currentSongId]);

  const scrollPrev = useCallback(() => {
    if (emblaApi) emblaApi.scrollPrev();
  }, [emblaApi]);

  const scrollNext = useCallback(() => {
    if (emblaApi) emblaApi.scrollNext();
  }, [emblaApi]);

  const slidesRef = useRef(slides);
  const readingRef = useRef<SlideItem | undefined>(slides[initialSlide]);
  const isRestoringRef = useRef(false);

  slidesRef.current = slides;

  useEffect(() => {
    if (emblaApi) {
      const onSelect = () => {
        const newIndex = emblaApi.selectedScrollSnap();

        // A chart in a new key is missing for a moment while it loads. The viewer sits on a neighbor until then, which is not the page the person chose.
        if (!isRestoringRef.current) {
          readingRef.current = slidesRef.current[newIndex];
        }

        setCurrentSlideIndex(newIndex);
      };
      emblaApi.on("select", onSelect);
      setCurrentSlideIndex(emblaApi.selectedScrollSnap());
      return () => {
        emblaApi.off("select", onSelect);
      };
    }
  }, [emblaApi]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") scrollPrev();
      else if (e.key === "ArrowRight") scrollNext();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, scrollPrev, scrollNext]);

  // Slides change when a PDF's pages are counted, and when a refresh brings someone else's edit.
  const slideKeys = slides.map((slide) => slide.key).join("\n");
  const prevSlideKeysRef = useRef(slideKeys);
  useEffect(() => {
    if (!emblaApi || slidesRef.current.length === 0 || prevSlideKeysRef.current === slideKeys) {
      return;
    }

    prevSlideKeysRef.current = slideKeys;
    isRestoringRef.current = true;

    const index = findSlideIndex(
      slidesRef.current,
      readingRef.current,
      emblaApi.selectedScrollSnap(),
    );

    emblaApi.reInit();
    emblaApi.scrollTo(index, true);
    setCurrentSlideIndex(index);
    isRestoringRef.current = false;
  }, [emblaApi, slideKeys]);

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        onOpenChange(false);
      }
    };

    document.addEventListener("fullscreenchange", onFullscreenChange);

    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, [onOpenChange]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const visual = window.visualViewport;

    if (!visual) {
      return;
    }

    // iPad Safari lays the page out taller than the part it shows under its floating toolbar, and slides the shown part around inside it. The viewer follows the shown part, or its top edge ends up under the toolbar.
    const follow = () => {
      const viewer = dialogContentRef.current;

      if (!viewer) {
        return;
      }

      viewer.style.top = `${visual.offsetTop}px`;
      viewer.style.height = `${visual.height}px`;
      viewer.style.setProperty("--viewer-height", `${visual.height}px`);
    };

    // The dialog mounts its content after this effect first runs.
    const timer = setTimeout(follow, 0);

    visual.addEventListener("resize", follow);
    visual.addEventListener("scroll", follow);

    return () => {
      clearTimeout(timer);
      visual.removeEventListener("resize", follow);
      visual.removeEventListener("scroll", follow);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const timer = setTimeout(() => {
      const viewer = dialogContentRef.current;

      // iPhone Safari, and iPad Safari before 16.4, have no element fullscreen. The viewer already fills the window, so there it just stays that way.
      if (typeof viewer?.requestFullscreen !== "function") {
        return;
      }

      // iPad Safari leaves element fullscreen when a touch drags downward, and a page cannot turn that off. A resting palm while drawing triggers it.
      if (window.matchMedia?.("(any-pointer: coarse)").matches) {
        return;
      }

      viewer.requestFullscreen().catch(() => undefined);
    }, 0);

    return () => clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    const updateDimensions = () => {
      if (carouselContainerRef.current) {
        setContainerDimensions({
          width: carouselContainerRef.current.clientWidth - 48,
          height: carouselContainerRef.current.clientHeight - 180,
        });
      }
    };

    updateDimensions();
    window.addEventListener("resize", updateDimensions);
    return () => window.removeEventListener("resize", updateDimensions);
  }, [isOpen]);

  const onDocumentLoadSuccess = ({ numPages }: { numPages: number }, path: string) => {
    // Notify the parent hook so it can expand slides
    if (onPdfPageCountDiscovered) {
      onPdfPageCountDiscovered(path, numPages);
    }
  };

  const renderInkLayer = (slide: SlideItem) => {
    if (!canHoldInk(slide.id)) {
      return null;
    }

    const page = toInkPage(slide);

    return (
      <>
        {isToolbarOpen && isLastingInk && setlistId ? (
          <div className="pointer-events-none absolute inset-0 rounded-lg ring-[3px] ring-inset ring-honey">
            <span className="absolute left-2 top-2 rounded-full bg-honey px-2.5 py-1 text-label font-medium text-surface-base">
              These markings show every time.
            </span>
          </div>
        ) : null}
        <InkLayer
          strokes={ink.visibleStrokes(page)}
          settings={inkSettings}
          fingerDraws={fingerDraws}
          isHidden={isInkHidden}
          isEditing={isToolbarOpen}
          activeSetlistId={activeSetlistId}
          onAddStroke={(stroke) => {
            ink.addStroke(page, stroke, activeSetlistId);
            setStrokeCount((count) => count + 1);
          }}
          onEraseStroke={(strokeId) => ink.removeStroke(page, strokeId)}
          onPenSeen={handlePenSeen}
        />
      </>
    );
  };

  /** Draws a slide's chords in the key it is shown in, or nothing while the page is shown as uploaded. */
  const renderChordLayer = (slide: SlideItem) => {
    const chords = slide.chordPages?.find(
      ({ page }) => page === (slide.pageNumber ?? 1),
    )?.chords;

    return chords && hasDrawnChords(slide) && originalSongId !== slide.song_id ? (
      <ChordLayer chords={chords} shift={slide.shift} />
    ) : null;
  };

  const teamKey = currentSongId ? keys?.teamKeys[currentSongId] : undefined;
  const isOriginalShown = Boolean(currentSongId) && originalSongId === currentSongId;
  const keyMessage =
    keys && currentSlide
      ? getKeyMessage({
          slide: currentSlide,
          teamKey,
          isOriginalShown,
          changeNotice: shownNotice?.songId === currentSongId ? shownNotice?.text : undefined,
        })
      : undefined;

  /** Does the one thing the key message offers. */
  const handleKeyMessageAction = () => {
    if (keyMessage?.action === "hide-original") {
      setOriginalSongId(undefined);
    } else if (currentSongId) {
      keys?.onPickKey(
        currentSongId,
        keyMessage?.action === "read" ? currentSlide?.keyInfo : undefined,
      );
    }
  };

  // The zoom pill and the "These markings show every time" label use the same strip along the top, and both matter more in the moment.
  const isSetInkHintHidden = zoom.scale > 1 || (isToolbarOpen && isLastingInk);

  /** Words the line that points at this set's notes on another chart of the slide's song, when there are any. */
  const describeSetInkHint = (slide: SlideItem | undefined) =>
    slide
      ? describeSetInkElsewhere(
          (setInkOnOtherCharts ?? [])
            .filter((chart) => chart.songId === slide.song_id)
            .map((chart) => chart.musicalKey),
        )
      : undefined;

  /** Renders the line that points at this set's notes on another chart of the slide's song. */
  const renderSetInkHint = (slide: SlideItem) => {
    const hint = describeSetInkHint(slide);

    return hint && !isSetInkHintHidden ? (
      <p className="pointer-events-none absolute right-14 top-3.5 z-10 max-w-[calc(100%-4.5rem)] truncate rounded-full border border-hairline bg-surface-overlay px-2.5 py-1 text-label text-fg-muted shadow-ambient-low">
        {hint}
      </p>
    ) : null;
  };

  // The Home Screen hint uses the top strip too, and it can wait for a chart where nothing else needs that strip.
  const isHomeScreenHintHidden =
    isToolbarOpen || zoom.scale > 1 || Boolean(describeSetInkHint(currentSlide));

  const currentPage =
    currentSlide && canHoldInk(currentSlide.id) ? toInkPage(currentSlide) : undefined;
  const hasSetInk = currentPage ? !isLastingInk && ink.hasSetInk(currentPage) : false;

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent
        ref={dialogContentRef}
        closeProps={penTap}
        className="fixed inset-0 z-50 m-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col rounded-none bg-background p-0 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]"
      >
        <div className="relative space-y-4 w-full h-full">
          <div
            ref={carouselContainerRef}
            className={`carousel-container relative h-full ${
              zoom.scale > 1 ? "touch-none" : "touch-pan-y"
            }`}
          >
            <div className="overflow-hidden h-full" ref={emblaRef}>
              <div className="flex h-full">
                {slides.map((slide) => (
                  <div key={slide.key} className="relative min-w-full flex-[0_0_100%] h-full">
                    <div className="space-y-4 flex flex-col h-full">
                      <div
                        data-zoom-viewport
                        className={`flex flex-1 justify-center rounded-lg bg-muted/20 ${
                          zoom.scale > 1 ? "overflow-hidden" : "overflow-y-auto overscroll-contain"
                        }`}
                      >
                        {slide.type === "image" && slide.url && (
                          <div
                            data-zoom-content
                            className={cn(ZOOM_CONTENT, slide.isLoadingChords && "invisible")}
                          >
                            <img
                              src={slide.url}
                              alt={slide.name}
                              draggable={false}
                              className="h-auto max-w-full rounded-lg object-contain"
                              style={{
                                maxHeight: `calc(var(--viewer-height, 100dvh) - ${CHART_BOTTOM_INSET}px)`,
                                maxWidth: "100%",
                              }}
                            />
                            {renderChordLayer(slide)}
                            {renderInkLayer(slide)}
                          </div>
                        )}
                        {slide.type === "pdf" && slide.url && (
                          <div
                            data-zoom-content
                            className={cn(ZOOM_CONTENT, slide.isLoadingChords && "invisible")}
                          >
                            <Document
                              file={slide.url}
                              onLoadSuccess={(pdf) => onDocumentLoadSuccess(pdf, slide.path)}
                              loading={
                                <div className="flex h-[400px] items-center justify-center">
                                  <div className="text-center">
                                    <div className="mb-2 animate-spin">
                                      <Music2Icon className="h-8 w-8" />
                                    </div>
                                    <p>Loading PDF...</p>
                                  </div>
                                </div>
                              }
                            >
                              <Page
                                pageNumber={slide.pageNumber}
                                width={Math.min(800, containerDimensions.width)}
                                renderTextLayer={false}
                                renderAnnotationLayer={false}
                              />
                            </Document>
                            {renderChordLayer(slide)}
                            {renderInkLayer(slide)}
                          </div>
                        )}
                      </div>
                    </div>
                    {slide.isLoadingChords ? (
                      <p
                        role="status"
                        className="absolute inset-x-0 top-1/3 text-center text-body text-fg-muted"
                      >
                        Loading chords
                      </p>
                    ) : null}
                    {renderSetInkHint(slide)}
                  </div>
                ))}
              </div>
            </div>

            {isHomeScreenHintHidden ? null : (
              <div className="absolute left-2 top-2.5 z-60 max-w-[calc(100%-4rem)]" {...penTap}>
                <HomeScreenHint />
              </div>
            )}

            {zoom.scale > 1 ? (
              <button
                type="button"
                aria-label="Reset zoom"
                style={penTap.style}
                onPointerUp={penTap.onPointerUp}
                onClickCapture={penTap.onClickCapture}
                onClick={zoom.reset}
                className="absolute left-1/2 top-2.5 z-60 inline-flex h-9 -translate-x-1/2 items-center rounded-full border border-hairline bg-surface-overlay px-3 font-mono text-label tabular-nums text-fg-muted shadow-ambient-low transition-transform duration-fast ease-out-quart active:scale-[0.96]"
              >
                {Math.round(zoom.scale * 100)}%
              </button>
            ) : null}

            {ink.status === "unsaved" ? (
              <p
                role="status"
                className={`pointer-events-none absolute right-2 rounded-full border border-hairline bg-surface-overlay px-2.5 py-1 text-label text-coral shadow-ambient-low ${
                  isToolbarOpen
                    ? "bottom-[79px] z-40 max-[559px]:bottom-[118px]"
                    : "bottom-[72px] z-60"
                }`}
              >
                Not saved yet
              </p>
            ) : null}

            {isToolbarOpen || !currentPage ? null : (
              <button
                type="button"
                aria-label="Mark up"
                style={penTap.style}
                onPointerUp={penTap.onPointerUp}
                onClickCapture={penTap.onClickCapture}
                onClick={() => setIsToolbarOpen(true)}
                className="absolute bottom-3 right-2 z-60 inline-flex h-[52px] w-[52px] items-center justify-center rounded-xl border border-hairline bg-surface-overlay text-fg-muted shadow-ambient-modal transition-transform duration-fast ease-out-quart active:scale-[0.96]"
              >
                <PenLineIcon className="h-5 w-5" strokeWidth={1.75} />
              </button>
            )}

            {keys && currentSlide && !(isToolbarOpen && currentPage) ? (
              <ViewerKeys
                viewedKey={currentSlide.keyInfo ?? ""}
                teamKey={teamKey}
                fixedReason={
                  currentSlide.canChangeKey ? undefined : describeFixedKey(currentSlide)
                }
                isOpen={isKeyPanelOpen}
                onOpenChange={setIsKeyPanelOpen}
                onPickKey={(key) => {
                  setOriginalSongId(undefined);
                  keys.onPickKey(currentSlide.song_id, key);
                }}
                original={
                  hasDrawnChords(currentSlide)
                    ? {
                        isShown: isOriginalShown,
                        onToggle: () =>
                          setOriginalSongId(isOriginalShown ? undefined : currentSlide.song_id),
                      }
                    : undefined
                }
                penTap={penTap}
              />
            ) : null}

            {isToolbarOpen && currentPage ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-50 flex justify-center px-2 pb-3">
                <div className="pointer-events-auto" {...penTap}>
                  <InkToolbar
                    settings={inkSettings}
                    onSettingsChange={handleInkSettingsChange}
                    isHidden={isInkHidden}
                    onToggleHidden={() => setIsInkHidden((hidden) => !hidden)}
                    canUndo={ink.canUndo(currentPage)}
                    canRedo={ink.canRedo(currentPage)}
                    onUndo={() => ink.undo(currentPage)}
                    onRedo={() => ink.redo(currentPage)}
                    onClear={() => ink.clearPage(currentPage, activeSetlistId)}
                    onKeepOnChart={hasSetInk ? () => ink.keepOnChart(currentPage) : undefined}
                    scope={
                      setlistId
                        ? {
                            isLasting: isLastingInk,
                            onChange: setIsLastingInk,
                          }
                        : undefined
                    }
                    fingerDrawing={
                      hasSeenPen
                        ? {
                            isOn: isFingerDrawingOn,
                            onToggle: () => {
                              saveFingerDraws(!isFingerDrawingOn);
                              setIsFingerDrawingOn(!isFingerDrawingOn);
                            },
                          }
                        : undefined
                    }
                    collapseKey={strokeCount}
                    onClose={() => setIsToolbarOpen(false)}
                    pager={
                      fingerDraws
                        ? {
                            label: `${currentSlideIndex + 1} / ${slides.length}`,
                            onPrevious: scrollPrev,
                            onNext: scrollNext,
                          }
                        : undefined
                    }
                  />
                </div>
              </div>
            ) : null}

            {currentSlide &&
              !(isToolbarOpen && currentPage) &&
              Boolean(currentSlide.notes || currentSlide.sectionOrder?.length || keyMessage) && (
                <NotesBar
                  className={cn(
                    ink.status === "unsaved" ? "max-[1023px]:pr-[118px]" : "max-[791px]:pr-14",
                    keys && "max-[791px]:pl-14",
                  )}
                  keyMessage={keyMessage?.text}
                  keyAction={
                    keyMessage?.actionLabel
                      ? { label: keyMessage.actionLabel, onSelect: handleKeyMessageAction }
                      : undefined
                  }
                  notes={currentSlide.notes}
                  songTitle={currentSlide.songTitle || ""}
                  sectionOrder={currentSlide.sectionOrder}
                />
              )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export type { ViewerKeyControls };
