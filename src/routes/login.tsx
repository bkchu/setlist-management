import { createFileRoute } from "@tanstack/react-router";
import { toSearchString } from "@/lib/search-params";
import Login from "@/pages/login";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { mode?: string; notice?: string } => ({
    mode: toSearchString(search.mode),
    notice: toSearchString(search.notice),
  }),
  component: Login,
});
