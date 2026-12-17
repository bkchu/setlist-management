import { createFileRoute } from "@tanstack/react-router";
import { InvitePage } from "@/pages/invite";

/** Hands the invite secret from the URL to the page. */
function InviteRoute() {
  const { token } = Route.useParams();

  return <InvitePage token={token} />;
}

export const Route = createFileRoute("/invite/$token")({
  component: InviteRoute,
});
