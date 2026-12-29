import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Music2Icon, PenLineIcon, PlayIcon } from "lucide-react";
import { Document, Page } from "react-pdf";
import useEmblaCarousel from "embla-carousel-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { SongVideoDock } from "@/components/setlists/song-video-player";
import { SlideItem, SongFile, SongVideo } from "@/types";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { NotesBar, NotesButton, readNotesHidden, saveNotesHidden } from "./notes-bar";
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
import { ChartChordEditor } from "@/components/charts/chords/chart-chord-editor";
import { ChartNoticeLine } from "@/components/charts/chords/chart-notice-line";
import { ReadingSweep } from "@/components/charts/chords/reading-sweep";
import {
  getKeyOnScreen,
  getTeamShift,
  getViewerNotice,
  hasDrawnChords,
  isChangingKey,
} from "@/components/charts/chords/viewer-notice";
import type { KeyChange } from "@/components/charts/chords/viewer-notice";
import { ViewerKeys } from "@/components/charts/chords/viewer-keys";
import { useIsIdle } from "@/hooks/use-is-idle";
import { useReadAhead } from "@/hooks/use-read-charts";
import { useTimedNotice } from "@/hooks/use-timed-notice";
import { getFixedReason } from "@/lib/chords/chart-notice";
import { getCapoFret } from "@/lib/chords/chord";
import type { NoticeAction } from "@/lib/chords/chart-notice";
import type { DroppedCapo } from "@/lib/setlist-keys";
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
  /** The song to start on; without it the viewer starts on `initialSlide`. */
  initialSongId?: string;
  initialSlide?: number;
  onPdfPageCountDiscovered?: (path: string, numPages: number) => void;
  /** Ink drawn in the viewer belongs to this setlist; without it, ink stays on the chart. */
  setlistId?: string;
  /** Lets the person pick the key they see; without it the viewer has no key button. */
  keys?: ViewerKeyControls;
  /** The video to play along with, by song id. */
  videos?: ReadonlyMap<string, SongVideo>;
  noteControls?: ViewerNoteControls;
}

/** All by song id. */
type ViewerNoteControls = {
  /** The songs whose notes changed since this person last read them. */
  newSongIds: ReadonlySet<string>;
  onRead: (songId: string) => void;
  onEdit: (songId: string) => void;
};

type ViewerKeyControls = {
  /** The key the team plays each song in, by song id. */
  teamKeys: Record<string, string>;
  /** Gets no key to go back to the team's. */
  onPickKey: (songId: string, key: string | undefined) => void;
  /** What to say, once, about team keys that changed since the person last looked. */
  changeNotices: ReadonlyMap<string, string>;
  /** The capos a person has to move because the team's key changed, by song id. */
  droppedCapos?: ReadonlyMap<string, DroppedCapo>;
  /** The own key a person last played each song in, in any setlist, by song id. */
  lastOwnKeys?: Record<string, string>;
  /** Opens where the team's key of a song is changed; missing where no setlist sets one. */
  onEditTeamKey?: (songId: string) => void;
  /** Opens where a song gets another chart. */
  onAddChart?: (songId: string) => void;
  /** The team keys from before this person changed them a moment ago, by song id. */
  undoKeys?: ReadonlyMap<string, string>;
  onUndoTeamKey?: (songId: string) => void;
  /** Called when a song's chart is on screen. */
  onSongShown: (songId: string) => void;
};

const ZOOM_CONTENT =
  "relative h-fit w-fit max-w-full origin-top-left data-zoom-eased:transition-transform data-zoom-eased:duration-fast data-zoom-eased:ease-out-quart motion-reduce:data-zoom-eased:transition-none";

const NO_CHARTS: SongFile[] = [];
const LETTER_RATIO = 8.5 / 11;
// The gap under the open key panel plus one above it.
const PANEL_CLEARANCE = 24;
const SMALLEST_PAGE_SCALE = 0.7;
const BUTTONS_REST_AFTER_MS = 4000;
// Long enough to read a notice and reach for its button.
const NOTICE_RESTS_AFTER_MS = 10_000;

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
  initialSongId,
  initialSlide = Math.max(
    0,
    slides.findIndex((slide) => slide.song_id === initialSongId),
  ),
  onPdfPageCountDiscovered,
  setlistId,
  keys,
  videos,
  noteControls,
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
  const [chartArea, setChartArea] = useState<HTMLDivElement | null>(null);
  const [pageScale, setPageScale] = useState(1);
  const [chartAreaSize, setChartAreaSize] = useState({ width: 0, height: 0 });
  /** How wide each PDF page is for its height, by slide. */
  const [pdfRatios, setPdfRatios] = useState<Record<string, number>>({});

  // Use slides directly - expansion is handled by the hook
  const currentSlide = slides[currentSlideIndex];

  const [areNotesHidden, setAreNotesHidden] = useState(readNotesHidden);
  const [isKeyPanelOpen, setIsKeyPanelOpen] = useState(false);
  const [isVideoOpen, setIsVideoOpen] = useState(false);
  const [originalSongId, setOriginalSongId] = useState<string>();
  const [checkedFileId, setCheckedFileId] = useState<string>();
  const checkedSlide = slides.find((slide) => slide.id === checkedFileId);
  const isChecking = Boolean(checkedSlide);
  const [keyTileWidth, setKeyTileWidth] = useState(0);
  const isIdle = useIsIdle(isOpen, BUTTONS_REST_AFTER_MS);
  const closeTopRef = useRef<() => boolean>(() => false);

  /** Closes whatever lies over the chart, and tells whether there was anything. */
  closeTopRef.current = () => {
    if (!isChecking && !isKeyPanelOpen) {
      return false;
    }

    if (isChecking) {
      setCheckedFileId(undefined);
    } else {
      setIsKeyPanelOpen(false);
    }

    return true;
  };
  const [shownChange, setShownChange] = useState<KeyChange & { songId: string; teamKey?: string }>();
  const currentSongId = currentSlide?.song_id;
  const currentVideo = currentSongId ? videos?.get(currentSongId) : undefined;
  const isVideoShown = isVideoOpen && Boolean(currentVideo);
  const currentNotice = currentSongId ? keys?.changeNotices.get(currentSongId) : undefined;
  const currentDropped = currentSongId ? keys?.droppedCapos?.get(currentSongId) : undefined;
  const currentTeamKey = currentSongId ? keys?.teamKeys[currentSongId] : undefined;
  const onSongShown = keys?.onSongShown;
  const fixedReason = currentSlide
    ? getFixedReason(currentSlide.charts ?? [], currentSlide.uploadedKeys ?? [])
    : undefined;
  // A chart nobody can move leaves no capo to pick, and neither does a key that needs none.
  const isCapoOpen = Boolean(currentDropped?.fret) && !fixedReason;

  // Someone with a capo wants another key even when the chart is in the team's.
  useReadAhead((isOpen && keys ? currentSlide?.chartsToReadAhead : undefined) ?? NO_CHARTS);

  // The page forgets a notice once its chart is on screen, so the viewer holds on to it while that chart stays up.
  useEffect(() => {
    if (!isOpen || !currentSongId || !onSongShown) {
      return;
    }

    if (currentNotice) {
      setShownChange({
        songId: currentSongId,
        teamKey: currentTeamKey,
        text: currentNotice,
        dropped: currentDropped,
      });
    } else {
      // The team went back to the old key, so there is nothing to tell anymore.
      setShownChange((change) => (change?.teamKey !== currentTeamKey ? undefined : change));
    }

    // Swiping past is not reading, and a capo in the wrong place is heard, so that comes back until it had its time on screen.
    if (!isCapoOpen) {
      onSongShown(currentSongId);
    }
  }, [
    isOpen,
    currentSongId,
    currentTeamKey,
    currentNotice,
    currentDropped,
    isCapoOpen,
    onSongShown,
  ]);

  // Its chart is gone, so the chord screen must not come back when another song's chart does.
  useEffect(() => {
    if (checkedFileId && !isChecking) {
      setCheckedFileId(undefined);
    }
  }, [checkedFileId, isChecking]);

  useEffect(() => {
    setIsVideoOpen(false);
    setIsKeyPanelOpen(false);
    setOriginalSongId(undefined);
    setShownChange((change) => (change?.songId === currentSongId ? change : undefined));
  }, [currentSongId]);

  const scrollPrev = useCallback(() => {
    if (emblaApi) emblaApi.scrollPrev();
  }, [emblaApi]);

  const scrollNext = useCallback(() => {
    if (emblaApi) emblaApi.scrollNext();
  }, [emblaApi]);

  const slidesRef = useRef(slides);
  // The song's chart may still be on its way in a key that was just saved.
  const readingRef = useRef<Pick<SlideItem, "key" | "song_id"> | undefined>(
    initialSongId && slides[initialSlide]?.song_id !== initialSongId
      ? { key: "", song_id: initialSongId }
      : slides[initialSlide],
  );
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

  // A message from the page behind would lie over the key and the notes.
  useEffect(() => {
    if (isOpen) {
      toast.dismiss();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || isKeyPanelOpen || isChecking) {
      return undefined;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") scrollPrev();
      else if (e.key === "ArrowRight") scrollNext();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isKeyPanelOpen, isChecking, scrollPrev, scrollNext]);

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
      // Browsers leave fullscreen on Escape without telling the page about the key.
      if (!document.fullscreenElement && !closeTopRef.current()) {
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

  // The dialog puts its content in the page a moment after the viewer opens, so the observer follows the node.
  useEffect(() => {
    if (!chartArea || typeof ResizeObserver === "undefined") {
      return undefined;
    }

    const observer = new ResizeObserver(() =>
      setChartAreaSize({ width: chartArea.clientWidth, height: chartArea.clientHeight }),
    );

    observer.observe(chartArea);

    return () => observer.disconnect();
  }, [chartArea]);

  /** Finds the width at which a PDF page shows whole, as large as the screen allows. */
  const getPdfWidth = (slide: SlideItem) => {
    const fitted = (chartAreaSize.height - CHART_BOTTOM_INSET) * (pdfRatios[slide.key] ?? LETTER_RATIO);

    // Without a size yet the page takes its own.
    return Math.floor(Math.min(chartAreaSize.width, fitted)) || undefined;
  };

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

  const isOriginalShown = Boolean(currentSongId) && originalSongId === currentSongId;
  const viewerNotice =
    keys && currentSlide
      ? getViewerNotice({
          slide: currentSlide,
          teamKey: currentTeamKey,
          isOriginalShown,
          change: shownChange?.songId === currentSongId ? shownChange : undefined,
          lastOwnKey: currentSongId ? keys.lastOwnKeys?.[currentSongId] : undefined,
          undoKey: currentSongId ? keys.undoKeys?.get(currentSongId) : undefined,
        })
      : undefined;
  const keyOnScreen = currentSlide ? getKeyOnScreen(currentSlide, isOriginalShown) : "";
  const fretOnScreen =
    currentTeamKey && keyOnScreen ? getCapoFret(currentTeamKey, keyOnScreen) : undefined;
  const isCapoOnScreen = Boolean(fretOnScreen) && keyOnScreen === currentSlide?.keyInfo;

  const handlePickKey = (key: string | undefined) => {
    if (currentSongId) {
      setOriginalSongId(undefined);
      // Whoever picks a key has seen that the team's changed.
      setShownChange(undefined);
      keys?.onPickKey(currentSongId, key);
    }
  };

  const hasNotes = Boolean(currentSlide?.notes || currentSlide?.sectionOrder?.length);

  const hasNewNotes = Boolean(currentSongId && noteControls?.newSongIds.has(currentSongId));
  const areNotesOnScreen = isOpen && hasNotes && !areNotesHidden && !isToolbarOpen && !isKeyPanelOpen;
  const onReadNotes = noteControls?.onRead;

  useEffect(() => {
    if (areNotesOnScreen && hasNewNotes && currentSongId) {
      onReadNotes?.(currentSongId);
    }
  }, [areNotesOnScreen, hasNewNotes, currentSongId, onReadNotes]);

  /** Hides or shows the notes for every song, and remembers it on this device. */
  const handleNotesHiddenChange = (isHidden: boolean) => {
    setAreNotesHidden(isHidden);
    saveNotesHidden(isHidden);
  };

  const handleNoticeAction = (action: NoticeAction) => {
    if (action.type === "hide-original") {
      setOriginalSongId(undefined);
    } else if (action.type === "keep-own-key") {
      handlePickKey(action.key);
    } else if (action.type === "add-chart" && currentSongId) {
      keys?.onAddChart?.(currentSongId);
    } else if (action.type === "undo-key" && currentSongId) {
      keys?.onUndoTeamKey?.(currentSongId);
    }
  };

  const timedNotice = useTimedNotice(viewerNotice?.notice, viewerNotice?.chart.id);
  const noticeLine = viewerNotice && timedNotice ? (
    <ChartNoticeLine
      isLarge
      notice={timedNotice}
      unread={currentSlide?.unreadCharts ?? NO_CHARTS}
      onCheck={() => setCheckedFileId(viewerNotice.chart.id)}
      onViewerAction={handleNoticeAction}
    />
  ) : null;

  const isResting = !isKeyPanelOpen && !isToolbarOpen && !isChecking;
  // Every song and every new message gets its time on screen.
  const isLongIdle = useIsIdle(isOpen, NOTICE_RESTS_AFTER_MS, {
    resetKey: `${currentSongId} ${viewerNotice?.notice.text}`,
  });
  const isNoticeResting = isResting && isLongIdle && Boolean(noticeLine) && !timedNotice?.wait;

  // It had its time on screen, so whoever plays on without a capo has read what to do.
  useEffect(() => {
    if (isNoticeResting && isCapoOpen && currentSongId) {
      onSongShown?.(currentSongId);
    }
  }, [isNoticeResting, isCapoOpen, currentSongId, onSongShown]);

  // The open panel would hide the chart's last lines, so the page steps back until all of it shows above.
  useLayoutEffect(() => {
    const viewer = dialogContentRef.current;
    const panel = viewer?.querySelector<HTMLElement>("[data-key-panel]");
    const page = viewer?.querySelector<HTMLElement>("[data-current-slide] [data-zoom-content]");

    if (!isKeyPanelOpen || !panel || !page || zoom.scale > 1) {
      setPageScale(1);
      return undefined;
    }

    const fit = () => {
      const room = chartAreaSize.height - panel.offsetHeight - PANEL_CLEARANCE;

      setPageScale(
        page.offsetHeight > 0
          ? Math.max(SMALLEST_PAGE_SCALE, Math.min(1, room / page.offsetHeight))
          : 1,
      );
    };

    fit();

    if (typeof ResizeObserver === "undefined") {
      return undefined;
    }

    // A chart that is still loading gets its height later.
    const observer = new ResizeObserver(fit);

    observer.observe(page);
    observer.observe(panel);

    return () => observer.disconnect();
  }, [isKeyPanelOpen, zoom.scale, chartAreaSize.height, currentSlide]);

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
        closeProps={{
          ...penTap,
          className:
            cn(
              "z-60 border border-hairline bg-surface-overlay shadow-ambient-low transition-opacity duration-fast group-data-resting/viewer:pointer-events-none group-data-resting/viewer:opacity-0 touch:right-2 touch:top-2",
              // The open panel has its own way out, right under the thumb.
              isKeyPanelOpen && "max-[559px]:hidden",
              // On a phone the top corner is out of the thumb's reach and lies on the chart's first line.
              !isToolbarOpen &&
                !isKeyPanelOpen &&
                "max-[559px]:bottom-[calc(12px+env(safe-area-inset-bottom))]! max-[559px]:top-auto! max-[559px]:h-14! max-[559px]:w-[46px]! max-[559px]:rounded-xl max-[559px]:shadow-ambient-modal",
            ),
        }}
        onEscapeKeyDown={(eventArgs) => {
          if (isKeyPanelOpen) {
            eventArgs.preventDefault();
            setIsKeyPanelOpen(false);
          }
        }}
        // Someone who plays has stopped touching the screen, and then only the chart and its key matter.
        data-resting={
          isIdle && isResting ? true : undefined
        }
        className="group/viewer fixed inset-0 z-50 m-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col rounded-none bg-background p-0 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]"
      >
        {/* Keeps the stacking of the chart's buttons to itself, so the chord screen can lie over all of them. */}
        <div className="relative isolate flex h-full w-full flex-col">
          {currentVideo && isVideoOpen ? (
            <SongVideoDock
              video={currentVideo}
              title={currentSlide?.songTitle ?? ""}
              onHide={() => setIsVideoOpen(false)}
            />
          ) : null}
          <div
            ref={setChartArea}
            className={`carousel-container relative min-h-0 flex-1 ${
              zoom.scale > 1 ? "touch-none" : "touch-pan-y"
            }`}
          >
            <div className="overflow-hidden h-full" ref={emblaRef}>
              <div className="flex h-full">
                {slides.map((slide) => (
                  <div key={slide.key} className="relative min-w-full flex-[0_0_100%] h-full">
                    <div
                      data-current-slide={slide === currentSlide || undefined}
                      className="flex h-full origin-top flex-col space-y-4 transition-transform duration-fast ease-out-quart motion-reduce:transition-none"
                      style={
                        slide === currentSlide && pageScale < 1
                          ? { transform: `scale(${pageScale})` }
                          : undefined
                      }
                    >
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
                                maxHeight: `calc(${
                                  isVideoShown && chartAreaSize.height > 0
                                    ? `${chartAreaSize.height}px`
                                    : "var(--viewer-height, 100dvh)"
                                } - ${CHART_BOTTOM_INSET}px)`,
                                maxWidth: "100%",
                              }}
                            />
                            {renderChordLayer(slide)}
                            {isKeyPanelOpen && isChangingKey(slide) ? (
                              <ReadingSweep songFileId={slide.id} />
                            ) : null}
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
                                width={getPdfWidth(slide)}
                                onLoadSuccess={(page) => {
                                  // The page's own size leaves out that a scan may be stored on its side.
                                  const { width, height } = page.getViewport({ scale: 1 });

                                  setPdfRatios((ratios) => ({
                                    ...ratios,
                                    [slide.key]: width / height,
                                  }));
                                }}
                                renderTextLayer={false}
                                renderAnnotationLayer={false}
                              />
                            </Document>
                            {renderChordLayer(slide)}
                            {isKeyPanelOpen && isChangingKey(slide) ? (
                              <ReadingSweep songFileId={slide.id} />
                            ) : null}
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

            {ink.status === "unsaved" && !isKeyPanelOpen ? (
              <p
                role="status"
                className={`pointer-events-none absolute right-2 rounded-full border border-hairline bg-surface-overlay px-2.5 py-1 text-label text-fg shadow-ambient-low ${
                  isToolbarOpen
                    ? "bottom-[79px] z-40 max-[559px]:bottom-[118px]"
                    : "bottom-[72px] z-60"
                }`}
              >
                <span aria-hidden className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-coral align-middle" />
                Not saved yet
              </p>
            ) : null}

            {isToolbarOpen || isKeyPanelOpen || !currentPage ? null : (
              <button
                type="button"
                aria-label="Mark up"
                style={penTap.style}
                onPointerUp={penTap.onPointerUp}
                onClickCapture={penTap.onClickCapture}
                onClick={() => setIsToolbarOpen(true)}
                className="absolute bottom-3 right-2 z-60 inline-flex h-14 w-14 max-[559px]:right-[60px] max-[559px]:w-[46px] items-center justify-center rounded-xl border border-hairline bg-surface-overlay text-fg-muted shadow-ambient-modal transition-[opacity,transform] duration-fast ease-out-quart active:scale-[0.96] group-data-resting/viewer:pointer-events-none group-data-resting/viewer:opacity-0"
              >
                <PenLineIcon className="h-5 w-5" strokeWidth={1.75} />
              </button>
            )}

            {currentVideo && !isVideoOpen && !isToolbarOpen && !isKeyPanelOpen ? (
              <button
                type="button"
                aria-label="Play the video"
                style={penTap.style}
                onPointerUp={penTap.onPointerUp}
                onClickCapture={penTap.onClickCapture}
                onClick={() => setIsVideoOpen(true)}
                className="absolute bottom-3 right-[72px] z-60 inline-flex h-14 w-14 max-[559px]:right-[112px] max-[559px]:w-[46px] items-center justify-center rounded-xl border border-hairline bg-surface-overlay text-fg-muted shadow-ambient-modal transition-[opacity,transform] duration-fast ease-out-quart active:scale-[0.96] group-data-resting/viewer:pointer-events-none group-data-resting/viewer:opacity-0"
              >
                <PlayIcon className="h-5 w-5" strokeWidth={1.75} />
              </button>
            ) : null}

            {keys && currentSlide && !(isToolbarOpen && currentPage) ? (
              <>
                <p className="sr-only" role="status">
                  {keyOnScreen
                    ? `Now showing ${isCapoOnScreen ? `capo ${fretOnScreen}, ${keyOnScreen} shapes` : `${keyOnScreen} chords`}`
                    : ""}
                </p>
                <ViewerKeys
                  keyOnScreen={keyOnScreen}
                  askedKey={currentSlide.keyInfo ?? ""}
                  teamKey={currentTeamKey}
                  originalKey={currentSlide.musicalKey}
                  isChanging={isChangingKey(currentSlide)}
                  fixedReason={fixedReason}
                  isOpen={isKeyPanelOpen}
                  onOpenChange={setIsKeyPanelOpen}
                  onPickKey={handlePickKey}
                  onEditTeamKey={
                    keys.onEditTeamKey && currentSongId
                      ? () => keys.onEditTeamKey?.(currentSongId)
                      : undefined
                  }
                  original={
                    hasDrawnChords(currentSlide)
                      ? {
                          isShown: isOriginalShown,
                          onShow: () => setOriginalSongId(currentSlide.song_id),
                        }
                      : undefined
                  }
                  // The panel says a wait beside the capos and has the capos itself, and guesses can wait until it closes.
                  notice={
                    timedNotice?.wait ||
                    timedNotice?.actions.some(({ type }) => type === "keep-own-key") ||
                    timedNotice?.actions[0]?.type === "check"
                      ? undefined
                      : noticeLine
                  }
                  isNoticeShown={Boolean(noticeLine) && !isNoticeResting}
                  // What only had to be said once needs no mark that it is still there.
                  isNoticeResting={
                    isNoticeResting &&
                    Boolean(timedNotice?.actions.some(({ type }) => type !== "undo-key"))
                  }
                  onTileWidthChange={setKeyTileWidth}
                  waitText={timedNotice?.wait ? timedNotice.text : undefined}
                  penTap={penTap}
                />
              </>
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
              !isKeyPanelOpen &&
              Boolean(
                (hasNotes && !areNotesHidden) || (noticeLine && !isNoticeResting),
              ) && (
                <NotesBar
                  className={cn(
                    ink.status === "unsaved" || (currentVideo && !isVideoOpen)
                      ? "max-[1023px]:pr-[136px]"
                      : "max-[1023px]:pr-14",
                    keys && "pl-(--key-tile) min-[1024px]:pr-(--key-tile)",
                    // A phone has no room beside the buttons, so there the bar goes above them.
                    keys && "max-[559px]:bottom-[100px] max-[559px]:px-0",
                  )}
                  style={{ "--key-tile": `${keyTileWidth}px` } as CSSProperties}
                  notice={isNoticeResting ? undefined : noticeLine}
                  notes={currentSlide.notes}
                  sectionOrder={currentSlide.sectionOrder}
                  isHidden={areNotesHidden}
                  onHide={() => handleNotesHiddenChange(true)}
                  onEdit={
                    noteControls && currentSongId
                      ? () => noteControls.onEdit(currentSongId)
                      : undefined
                  }
                />
              )}

            {hasNotes && areNotesHidden && !isToolbarOpen && !isKeyPanelOpen ? (
              <NotesButton
                isAboveBar={Boolean(noticeLine) && !isNoticeResting}
                hasNotes={Boolean(currentSlide?.notes)}
                isNew={hasNewNotes}
                onClick={() => handleNotesHiddenChange(false)}
              />
            ) : null}
          </div>
        </div>
        {checkedSlide ? (
          <ChartChordEditor
            file={checkedSlide}
            url={checkedSlide.url}
            // The answers are for everyone, so they are asked in the key everyone plays.
            shift={getTeamShift(checkedSlide, currentTeamKey) ?? checkedSlide.shift}
            songTitle={checkedSlide.songTitle}
            container={dialogContentRef.current}
            onClose={() => setCheckedFileId(undefined)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export type { ViewerKeyControls };
