import { createFileRoute } from "@tanstack/react-router";
import Songs from "@/pages/songs";

export const Route = createFileRoute("/_app/songs")({
  component: Songs,
});
