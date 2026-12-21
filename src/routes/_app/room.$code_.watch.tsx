import { createFileRoute, notFound } from "@tanstack/react-router";
import { WatchScreen } from "@/components/watch/watch-screen";
import { ROOM_CODE_PATTERN, normalizeRoomCode } from "@/shared/constants";

export const Route = createFileRoute("/_app/room/$code_/watch")({
  ssr: false,
  beforeLoad: ({ params }) => {
    if (!ROOM_CODE_PATTERN.test(normalizeRoomCode(params.code))) {
      throw notFound();
    }
  },
  head: () => ({ meta: [{ title: "Big screen · Avalon" }] }),
  component: WatchPage,
});

function WatchPage() {
  const { code } = Route.useParams();
  const roomCode = normalizeRoomCode(code);

  return <WatchScreen key={roomCode} code={roomCode} />;
}
