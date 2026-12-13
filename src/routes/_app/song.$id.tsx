import { createFileRoute } from "@tanstack/react-router";
import SongPage from "@/pages/song/[id]";

export const Route = createFileRoute("/_app/song/$id")({
  component: SongPage,
});
