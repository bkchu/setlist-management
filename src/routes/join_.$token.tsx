import { createFileRoute } from "@tanstack/react-router";
import { toSearchString } from "@/lib/search-params";
import { JoinLinkPage } from "@/pages/join-link";

/** Hands the share link secret to the page, and whether the visitor is returning from a provider sign-in that should finish the join. */
function JoinLinkRoute() {
  const { token } = Route.useParams();
  const { auto } = Route.useSearch();

  return <JoinLinkPage token={token} autoJoin={auto === "1"} />;
}

export const Route = createFileRoute("/join_/$token")({
  validateSearch: (search: Record<string, unknown>): { auto?: string } => ({
    auto: toSearchString(search.auto),
  }),
  component: JoinLinkRoute,
});
