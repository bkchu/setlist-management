import { Suspense, lazy } from "react";
import { Navigate, Outlet, createFileRoute } from "@tanstack/react-router";
import { CommandPalette } from "@/components/layout/command-palette";
import { MobileNav } from "@/components/layout/mobile-nav";
import { Sidebar } from "@/components/layout/sidebar";
import { useAuth } from "@/hooks/use-auth";

const DevDataToggle = import.meta.env.DEV
  ? lazy(() =>
      import("@/dev/break-ui/data-toggle").then((module) => ({
        default: module.DataToggle,
      }))
    )
  : null;

export const Route = createFileRoute("/_app")({
  component: AppShell,
});

function AppShell() {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="relative flex w-full min-h-dvh bg-surface-base text-fg">
      <div className="hidden md:block">
        <Sidebar />
      </div>
      <div className="flex-1 flex flex-col min-h-0 min-w-0 md:ml-[72px] lg:ml-60">
        <div className="flex-1 overflow-auto pb-[calc(64px+env(safe-area-inset-bottom))] md:pb-0">
          <Outlet />
        </div>
      </div>
      <div className="fixed bottom-0 left-0 right-0 z-50 md:hidden pb-[env(safe-area-inset-bottom)]">
        <MobileNav />
      </div>
      <CommandPalette />
      {DevDataToggle ? (
        <Suspense fallback={null}>
          <DevDataToggle />
        </Suspense>
      ) : null}
    </div>
  );
}
