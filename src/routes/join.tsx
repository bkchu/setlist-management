import { createFileRoute } from "@tanstack/react-router";
import { toSearchString } from "@/lib/search-params";
import JoinOrganization from "@/pages/join-organization";

export const Route = createFileRoute("/join")({
  validateSearch: (search: Record<string, unknown>): { code?: string } => ({
    code: toSearchString(search.code),
  }),
  component: JoinOrganization,
});
