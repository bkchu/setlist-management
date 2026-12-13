import { createFileRoute } from "@tanstack/react-router";
import Setlists from "@/pages/setlists";

export const Route = createFileRoute("/_app/setlists")({
  component: Setlists,
});
