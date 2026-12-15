export function healthResponse(version: Pick<WorkerVersionMetadata, "id">) {
  return Response.json(
    { status: "ok", version: version.id },
    { headers: { "cache-control": "no-store" } },
  );
}
