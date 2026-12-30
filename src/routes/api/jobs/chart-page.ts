import { createFileRoute } from "@tanstack/react-router";
import { handleChartPageJob } from "@/server/chart-page-job";

export const Route = createFileRoute("/api/jobs/chart-page")({
  server: {
    handlers: { POST: ({ request }) => handleChartPageJob(request) },
  },
});
