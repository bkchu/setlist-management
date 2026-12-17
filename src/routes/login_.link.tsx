import { createFileRoute } from "@tanstack/react-router";
import { toSearchString } from "@/lib/search-params";
import { SignInLinkPage } from "@/pages/sign-in-link";

/** Hands the sign-in token from the URL to the page. */
function SignInLinkRoute() {
  const { token } = Route.useSearch();

  return <SignInLinkPage token={token} />;
}

export const Route = createFileRoute("/login_/link")({
  validateSearch: (search: Record<string, unknown>): { token?: string } => ({
    token: toSearchString(search.token),
  }),
  component: SignInLinkRoute,
});
