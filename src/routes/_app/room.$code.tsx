import { createFileRoute, notFound } from "@tanstack/react-router";
import { RoomScreen } from "@/components/room/room-screen";
import { ROOM_CODE_PATTERN, normalizeRoomCode } from "@/shared/constants";

export const Route = createFileRoute("/_app/room/$code")({
  ssr: false,
  beforeLoad: ({ params }) => {
    if (!ROOM_CODE_PATTERN.test(normalizeRoomCode(params.code))) {
      throw notFound();
    }
  },
  head: () => ({ meta: [{ title: "Room · Avalon" }] }),
  component: RoomPage,
});

function RoomPage() {
  const { code } = Route.useParams();
  const roomCode = normalizeRoomCode(code);

  return <RoomScreen key={roomCode} code={roomCode} />;
}
