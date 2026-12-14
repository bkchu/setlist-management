import { createFileRoute } from "@tanstack/react-router";
import { toSearchString } from "@/lib/search-params";
import ResetPasswordPage from "@/pages/reset-password";

export const Route = createFileRoute("/reset-password")({
  validateSearch: (search: Record<string, unknown>): { token?: string; error?: string } => ({
    token: toSearchString(search.token),
    error: toSearchString(search.error),
  }),
  component: ResetPasswordPage,
});
