import handler from "@tanstack/react-start/server-entry";
import { ROOM_CODE_PATTERN } from "@/shared/constants";
import { SOCKET_PATH } from "@/shared/protocol";
import { wwwRedirect } from "@/server/www-redirect";

export { RoomObject } from "@/server/room/room-object";

const socketPrefix = `${SOCKET_PATH}/`;

export default {
  async fetch(request, env): Promise<Response> {
    const redirect = wwwRedirect(request);

    if (redirect) {
      return redirect;
    }

    const { pathname } = new URL(request.url);

    if (pathname.startsWith(socketPrefix)) {
      const code = pathname.slice(socketPrefix.length);

      if (!ROOM_CODE_PATTERN.test(code)) {
        return new Response("Not found", { status: 404 });
      }

      return env.ROOM.getByName(code).fetch(request);
    }

    return handler.fetch(request);
  },
} satisfies ExportedHandler<Env>;
