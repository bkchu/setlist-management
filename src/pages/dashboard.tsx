import { AppLayout } from "@/components/layout/app-layout";
import { useSongs } from "@/hooks/use-songs";
import { Plus, ArrowRight } from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { useGetSetlistsByOrganization } from "@/api/setlists/list";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { SetlistForm } from "@/components/setlists/setlist-form";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { Setlist } from "@/types";
import { useCreateSetlist } from "@/api/setlists/post";
import { format } from "date-fns";
import { motion } from "framer-motion";
import { countSongsNeedingAttention } from "@/lib/setlist-readiness";
import { pluralize } from "@/lib/pluralize";

function normalizeToDateOnly(date: Date | string) {
  const dateObj = typeof date === "string" ? new Date(date) : date;
  return new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
}

function getGreeting(hour: number): string {
  if (hour < 5) {
    return "Up late";
  }
  if (hour < 12) {
    return "Good morning";
  }
  if (hour < 17) {
    return "Good afternoon";
  }
  if (hour < 22) {
    return "Good evening";
  }
  return "Up late";
}

// One concise confidence line under the hero. Status-aware, never preachy.
function getHeroStatus(setlist: Setlist | undefined): string | null {
  if (!setlist) {
    return null;
  }

  const days = daysDiff(setlist.date);
  const songs = setlist.songs.length;
  const needsAttention = countSongsNeedingAttention(setlist.songs);
  const attentionStatus = `${pluralize(needsAttention, "song")} ${
    needsAttention === 1 ? "needs" : "need"
  } attention.`;

  if (days === 0 && songs > 0) {
    return needsAttention === 0
      ? "Today. You're set."
      : `Today. ${attentionStatus}`;
  }

  if (days === 0 && songs === 0) {
    return "Today. Add the songs.";
  }

  if (days === 1 && songs > 0) {
    return needsAttention === 0
      ? "Ready for tomorrow."
      : `Tomorrow. ${attentionStatus}`;
  }

  if (days === 1 && songs === 0) {
    return "Tomorrow. No songs yet.";
  }

  if (days <= 7 && songs > 0) {
    return `Looking good. ${days} days out.`;
  }

  if (days <= 7 && songs === 0) {
    return `${days} days out. Time to plan.`;
  }

  if (songs > 0) {
    return "Plenty of time. Already shaping up.";
  }

  return "Plenty of time to plan.";
}

function daysDiff(date: Date | string): number {
  const today = normalizeToDateOnly(new Date());
  const target = normalizeToDateOnly(date);
  const dayMs = 24 * 60 * 60 * 1000;
  return Math.round((target.getTime() - today.getTime()) / dayMs);
}

const heroMotion = {
  hidden: { opacity: 0, y: 6 },
  show: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.35,
      ease: [0.25, 1, 0.5, 1],
    },
  },
};

const stagger = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.06, delayChildren: 0.05 },
  },
};

export default function Dashboard() {
  const { songs, isLoading: isSongsLoading } = useSongs();
  const { user } = useAuth();
  const navigate = useNavigate();
  const {
    data: setlists = [],
    isLoading: isSetlistsLoading,
    isPending: isSetlistsPending,
  } = useGetSetlistsByOrganization(user?.organizationId);
  // React Query: isPending = no data yet (no cache, in flight or disabled).
  // We treat both as "not ready to make empty-state decisions."
  const isLoadingSetlists = isSetlistsLoading || isSetlistsPending;
  const createSetlist = useCreateSetlist();
  const [showSetlistForm, setShowSetlistForm] = useState(false);

  const today = normalizeToDateOnly(new Date());
  const sorted = [...setlists].sort(
    (setlistA, setlistB) =>
      new Date(setlistA.date).getTime() - new Date(setlistB.date).getTime()
  );
  const upcoming = sorted.filter(
    (setlist) => normalizeToDateOnly(setlist.date) >= today
  );
  const nextSetlist = upcoming[0];
  const lastSetlist = sorted
    .filter((setlist) => normalizeToDateOnly(setlist.date) < today)
    .at(-1);
  const restUpcoming = upcoming.slice(1, 6);

  const oneWeek = new Date(today);
  oneWeek.setDate(oneWeek.getDate() + 7);
  const emptyThisWeek = setlists.filter((setlist) => {
    const setlistDate = normalizeToDateOnly(setlist.date);
    return (
      setlistDate >= today &&
      setlistDate <= normalizeToDateOnly(oneWeek) &&
      setlist.songs.length === 0
    );
  });

  const firstName = user?.name?.split(" ")[0];
  const greeting = getGreeting(new Date().getHours());
  const heroStatus = getHeroStatus(nextSetlist);

  const handleCreateSetlist = async (setlistData: Partial<Setlist>) => {
    try {
      if (!user?.organizationId) throw new Error("No organization selected");
      const created = await createSetlist.mutateAsync({
        name: setlistData.name!,
        date: setlistData.date!,
        organizationId: user.organizationId,
      });
      setShowSetlistForm(false);
      toast.success("Setlist created", {
        description: `${setlistData.name} ready to plan.`,
      });
      navigate({ to: "/setlist/$id", params: { id: created.id } });
    } catch (error) {
      toast.error("Couldn't create setlist", {
        description:
          error instanceof Error ? error.message : "Try again in a moment.",
      });
    }
  };

  return (
    <AppLayout
      title={`${greeting}${firstName ? `, ${firstName}` : ""}`}
      subtitle={format(new Date(), "EEEE, MMMM d")}
      brand
      headerChildren={
        <Button
          onClick={() => setShowSetlistForm(true)}
          aria-label="New setlist"
        >
          <Plus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">New setlist</span>
        </Button>
      }
    >
      <motion.div
        className="flex flex-col gap-12"
        variants={stagger}
        initial="hidden"
        animate="show"
      >
        {/* Greeting: time-aware, warm without chatter */}
        <motion.div
          variants={heroMotion}
          className="text-label text-fg-muted md:hidden"
        >
          <span className="font-mono text-fg-dim">
            {format(new Date(), "EEE · MMM d")}
          </span>
          <span aria-hidden className="mx-2 text-fg-dim">
            ·
          </span>
          <span className="text-fg-muted">
            {greeting}
            {firstName ? `, ${firstName}` : ""}.
          </span>
        </motion.div>

        {/* Hero: next setlist (skeleton until query resolves to prevent empty-state flash) */}
        <motion.section variants={heroMotion} aria-labelledby="next-up">
          {isLoadingSetlists ? (
            <div className="rounded-lg bg-surface-elevated p-6">
              <Skeleton className="h-3 w-16 mb-3" />
              <Skeleton className="h-6 w-56 mb-2" />
              <Skeleton className="h-5 w-72 mb-6" />
              <Skeleton className="h-3 w-40" />
            </div>
          ) : nextSetlist ? (
            <Link
              to="/setlist/$id"
              params={{ id: nextSetlist.id }}
              className="group block rounded-lg bg-surface-elevated p-6 transition-colors duration-fast ease-out-quart hover:bg-[oklch(20%_0.008_60)]"
            >
              <div
                id="next-up"
                className="text-label text-honey uppercase tracking-wide"
              >
                {isToday(nextSetlist.date)
                  ? "Today"
                  : isThisWeek(nextSetlist.date)
                  ? "This week"
                  : "Up next"}
              </div>
              <h2 className="mt-2 text-display text-fg">
                {format(new Date(nextSetlist.date), "EEEE, MMMM d")}
              </h2>
              <div className="mt-1 text-headline text-fg-muted">
                {nextSetlist.name}
              </div>
              <div className="mt-6 flex items-center gap-4 text-mono text-fg-muted">
                <span>
                  {nextSetlist.songs.length}{" "}
                  {nextSetlist.songs.length === 1 ? "song" : "songs"}
                </span>
                <span aria-hidden className="text-fg-dim">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 text-fg transition-transform duration-fast ease-out-quart group-hover:translate-x-0.5">
                  Open <ArrowRight className="h-3 w-3" strokeWidth={2} />
                </span>
              </div>
              {heroStatus ? (
                <p className="mt-4 pt-4 border-t border-hairline text-body text-fg-muted">
                  {heroStatus}
                </p>
              ) : null}
            </Link>
          ) : lastSetlist ? (
            <Link
              to="/setlist/$id"
              params={{ id: lastSetlist.id }}
              className="group block rounded-lg border border-hairline p-6 transition-colors duration-fast ease-out-quart hover:bg-surface-elevated active:bg-surface-elevated"
            >
              <div
                id="next-up"
                className="text-label text-fg-dim uppercase tracking-wide"
              >
                Last service
              </div>
              <h2 className="mt-2 text-display text-fg">
                {format(new Date(lastSetlist.date), "EEEE, MMMM d")}
              </h2>
              <div className="mt-1 text-headline text-fg-muted">
                {lastSetlist.name}
              </div>
              <div className="mt-6 flex items-center gap-4 text-mono text-fg-muted">
                <span>
                  {lastSetlist.songs.length}{" "}
                  {lastSetlist.songs.length === 1 ? "song" : "songs"}
                </span>
                <span aria-hidden className="text-fg-dim">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 text-fg">
                  Open <ArrowRight className="h-3 w-3" strokeWidth={2} />
                </span>
              </div>
              <p className="mt-4 pt-4 border-t border-hairline text-body text-fg-muted">
                Nothing planned yet for the next one.
              </p>
            </Link>
          ) : (
            <div className="rounded-lg border border-hairline bg-transparent p-6">
              <div className="text-label text-fg-dim uppercase tracking-wide">
                Welcome back
              </div>
              <p className="mt-2 text-headline text-fg">
                Nothing on the calendar yet.
              </p>
              <p className="mt-1 text-body text-fg-muted">
                Plan a service and the songs will follow.
              </p>
              <div className="mt-4">
                <Button onClick={() => setShowSetlistForm(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  Plan a service
                </Button>
              </div>
            </div>
          )}
        </motion.section>

        {/* Empty-this-week warning */}
        {emptyThisWeek.length > 0 ? (
          <motion.section variants={heroMotion} aria-labelledby="needs-attention">
            <div className="flex items-center justify-between mb-3">
              <h3
                id="needs-attention"
                className="text-label text-fg-dim uppercase tracking-wide"
              >
                Needs attention
              </h3>
              <span className="text-label text-fg-dim font-mono">
                {emptyThisWeek.length}
              </span>
            </div>
            <ul className="border-t border-hairline">
              {emptyThisWeek.map((setlist) => (
                <li key={setlist.id}>
                  <Link
                    to="/setlist/$id"
                    params={{ id: setlist.id }}
                    className="group flex items-center justify-between gap-4 border-b border-hairline px-2 py-3 transition-colors duration-fast ease-out-quart hover:bg-surface-elevated"
                  >
                    <div className="min-w-0">
                      <div className="text-title text-fg truncate">
                        {setlist.name}
                      </div>
                      <div className="mt-0.5 text-label text-coral">
                        No songs yet · {daysUntil(setlist.date)}
                      </div>
                    </div>
                    <span
                      aria-hidden
                      className="text-mono text-fg-muted"
                    >
                      {format(new Date(setlist.date), "MMM d")}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </motion.section>
        ) : null}

        {/* Rest of upcoming */}
        {restUpcoming.length > 0 ? (
          <motion.section variants={heroMotion} aria-labelledby="upcoming">
            <div className="flex items-center justify-between mb-3">
              <h3
                id="upcoming"
                className="text-label text-fg-dim uppercase tracking-wide"
              >
                Coming up
              </h3>
              {upcoming.length > restUpcoming.length + 1 ? (
                <Link
                  to="/setlists"
                  className="text-label text-fg-muted hover:text-fg transition-colors duration-fast ease-out-quart"
                >
                  All setlists
                </Link>
              ) : null}
            </div>
            <ul className="border-t border-hairline">
              {restUpcoming.map((setlist) => (
                <li key={setlist.id}>
                  <Link
                    to="/setlist/$id"
                    params={{ id: setlist.id }}
                    className="flex items-center justify-between gap-4 border-b border-hairline px-2 py-3 transition-colors duration-fast ease-out-quart hover:bg-surface-elevated"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-title text-fg truncate">
                        {setlist.name}
                      </div>
                      <div className="mt-0.5 text-label text-fg-muted font-mono">
                        {setlist.songs.length}{" "}
                        {setlist.songs.length === 1 ? "song" : "songs"}
                      </div>
                    </div>
                    <span aria-hidden className="text-mono text-fg-muted whitespace-nowrap">
                      {format(new Date(setlist.date), "MMM d")}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </motion.section>
        ) : null}

        {/* Library glance */}
        <motion.section variants={heroMotion} aria-labelledby="library" className="pt-4">
          <h3
            id="library"
            className="text-label text-fg-dim uppercase tracking-wide mb-3"
          >
            Library
          </h3>
          <div className="border-t border-hairline">
            <Link
              to="/songs"
              className="flex items-center justify-between border-b border-hairline px-2 py-3 transition-colors duration-fast ease-out-quart hover:bg-surface-elevated"
            >
              <span className="text-body text-fg">Songs</span>
              {isSongsLoading ? (
                <Skeleton className="h-3 w-6" />
              ) : (
                <span className="text-mono text-fg-muted">{songs.length}</span>
              )}
            </Link>
            <Link
              to="/setlists"
              className="flex items-center justify-between border-b border-hairline px-2 py-3 transition-colors duration-fast ease-out-quart hover:bg-surface-elevated"
            >
              <span className="text-body text-fg">Setlists</span>
              {isLoadingSetlists ? (
                <Skeleton className="h-3 w-6" />
              ) : (
                <span className="text-mono text-fg-muted">{setlists.length}</span>
              )}
            </Link>
          </div>
        </motion.section>
      </motion.div>

      <SetlistForm
        open={showSetlistForm}
        onOpenChange={setShowSetlistForm}
        onSubmit={handleCreateSetlist}
      />
    </AppLayout>
  );
}

function isToday(date: Date | string): boolean {
  const today = normalizeToDateOnly(new Date());
  const target = normalizeToDateOnly(date);
  return today.getTime() === target.getTime();
}

function isThisWeek(date: Date | string): boolean {
  const today = normalizeToDateOnly(new Date());
  const target = normalizeToDateOnly(date);
  const sevenDays = new Date(today);
  sevenDays.setDate(sevenDays.getDate() + 7);
  return target > today && target <= sevenDays;
}

function daysUntil(date: Date | string): string {
  const days = daysDiff(date);

  if (days === 0) {
    return "today";
  }

  if (days === 1) {
    return "tomorrow";
  }

  if (days < 7) {
    return `in ${days} days`;
  }

  return format(normalizeToDateOnly(date), "MMM d");
}
