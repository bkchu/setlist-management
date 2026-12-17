import type { ReactElement } from "react";
import { act, render } from "@testing-library/react";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  type HistoryState,
} from "@tanstack/react-router";
import { parseSearch, stringifySearch } from "@/lib/search-params";

const APP_PATHS = [
  "/",
  "/songs",
  "/song/$id",
  "/setlists",
  "/setlist/$id",
  "/settings",
  "/login",
  "/reset-password",
  "/onboarding",
  "/join",
  "/join/$token",
  "/invite/$token",
  "/login/link",
] as const;

// jsdom does not implement scrollTo, which the router calls after every navigation.
window.scrollTo = () => {};

interface RenderWithRouterOptions {
  initialPath?: string;
  initialState?: HistoryState | null;
}

/**
 * Renders `ui` inside a real TanStack router whose route tree mirrors the app's paths.
 * `ui` lives in the root route, so it stays mounted across navigations the way the app shell does.
 */
async function renderWithRouter(
  ui: ReactElement,
  { initialPath = "/", initialState }: RenderWithRouterOptions = {},
) {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        {ui}
        <Outlet />
      </>
    ),
  });

  const routeTree = rootRoute.addChildren(
    APP_PATHS.map((path) =>
      createRoute({
        getParentRoute: () => rootRoute,
        path,
        component: () => null,
      }),
    ),
  );

  const history = createMemoryHistory({ initialEntries: [initialPath] });

  if (initialState) {
    history.replace(initialPath, initialState);
  }

  const router = createRouter({
    routeTree,
    history,
    parseSearch,
    stringifySearch,
  });

  // Loading first makes the initial render synchronous, so "is not in the document" checks are meaningful.
  await router.load();

  let view!: ReturnType<typeof render>;

  await act(async () => {
    view = render(<RouterProvider router={router} />);
  });

  return { ...view, router };
}

export { renderWithRouter };
