import { useLocation } from "@tanstack/react-router";

/**
 * Prints `pathname|state` with the router's own bookkeeping keys removed, so an empty state reads as `null`.
 */
function LocationProbe() {
  const location = useLocation();
  const routeState = Object.fromEntries(
    Object.entries(location.state).filter(
      ([stateKey]) => stateKey !== "key" && !stateKey.startsWith("__"),
    ),
  );
  const hasRouteState = Object.keys(routeState).length > 0;

  return (
    <output data-testid="location">
      {location.pathname}|{JSON.stringify(hasRouteState ? routeState : null)}
    </output>
  );
}

export { LocationProbe };
