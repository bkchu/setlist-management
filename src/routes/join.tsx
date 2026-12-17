import { createFileRoute } from "@tanstack/react-router";
import { JoinRetiredPage } from "@/pages/join-retired";

export const Route = createFileRoute("/join")({
  component: JoinRetiredPage,
});
