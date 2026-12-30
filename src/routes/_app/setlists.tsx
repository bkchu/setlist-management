import { createFileRoute } from "@tanstack/react-router";
import { toSearchString } from "@/lib/search-params";
import Setlists from "@/pages/setlists";

export const Route = createFileRoute("/_app/setlists")({
  validateSearch: (search: Record<string, unknown>): { q?: string } => ({
    q: toSearchString(search.q),
  }),
  component: Setlists,
});
