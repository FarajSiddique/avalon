import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";
import { healthResponse } from "@/server/health";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: () => healthResponse(env.CF_VERSION_METADATA),
    },
  },
});
