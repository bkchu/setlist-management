import { createFileRoute } from "@tanstack/react-router";
import { toSearchString } from "@/lib/search-params";
import Songs from "@/pages/songs";

export const Route = createFileRoute("/_app/songs")({
  validateSearch: (search: Record<string, unknown>): { q?: string } => ({
    q: toSearchString(search.q),
  }),
  component: Songs,
});
