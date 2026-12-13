import { createFileRoute } from "@tanstack/react-router";
import { SetlistPage } from "@/pages/setlist/[id]";

export const Route = createFileRoute("/_app/setlist/$id")({
  component: SetlistPage,
});
