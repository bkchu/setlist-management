import { createFileRoute } from "@tanstack/react-router";
import { toSearchString } from "@/lib/search-params";
import Dashboard from "@/pages/dashboard";

export const Route = createFileRoute("/_app/")({
  validateSearch: (search: Record<string, unknown>): { joined?: string } => ({
    joined: toSearchString(search.joined),
  }),
  component: Dashboard,
});
