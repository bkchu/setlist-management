import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { LoadingScreen } from "@/components/layout/loading-screen";
import { NotFoundRedirect } from "@/components/layout/not-found-redirect";
import { parseSearch, stringifySearch } from "@/lib/search-params";
import { routeTree } from "./routeTree.gen";

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5 * 60 * 1000,
        gcTime: 10 * 60 * 1000,
        retry: 2,
        refetchOnWindowFocus: false,
        refetchOnMount: false,
        refetchOnReconnect: false,
      },
    },
  });
}

function getRouter() {
  const queryClient = createQueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultNotFoundComponent: NotFoundRedirect,
    defaultPendingComponent: LoadingScreen,
    // The shell hands off to the client through the pending state; the default 500ms minimum would hold the loading screen on every page load.
    defaultPendingMinMs: 0,
    parseSearch,
    stringifySearch,
  });

  // Queries created during a server render hold gcTime timers that keep Node (and the build's prerender) alive.
  router.serverSsrLifecycle = {
    onServerSsrAttach: [
      (serverSsr) => serverSsr.onCleanup(() => queryClient.clear()),
    ],
  };

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }

  interface HistoryState {
    openNew?: boolean;
    /** The page was opened from the list its back link leads to, which is one step back. */
    fromList?: boolean;
  }
}

export { getRouter };
