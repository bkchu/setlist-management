import { createFileRoute } from "@tanstack/react-router";
import { toSearchString } from "@/lib/search-params";
import Onboarding from "@/pages/onboarding";

export const Route = createFileRoute("/onboarding")({
  validateSearch: (search: Record<string, unknown>): { code?: string } => ({
    code: toSearchString(search.code),
  }),
  component: Onboarding,
});
