import { createFileRoute } from "@tanstack/react-router";
import { handleLocalFileRequest } from "@/server/local-files";

function handleFileRequest({
  request,
  params,
}: {
  request: Request;
  params: { _splat?: string };
}): Promise<Response> {
  return handleLocalFileRequest(request, params._splat ?? "");
}

export const Route = createFileRoute("/api/files/$")({
  server: {
    handlers: { GET: handleFileRequest, PUT: handleFileRequest },
  },
});
