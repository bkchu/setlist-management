import { createFileRoute } from "@tanstack/react-router";
import { JoinLinkPage } from "@/pages/join-link";

/** Hands the share link secret to the page. */
function JoinLinkRoute() {
  const { token } = Route.useParams();

  return <JoinLinkPage token={token} />;
}

export const Route = createFileRoute("/join_/$token")({
  component: JoinLinkRoute,
});
