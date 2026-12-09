import { expect, test, type Page } from "@playwright/test";
import { closePlayers, createRoom, newPlayer, players } from "./room-helpers";

test.afterEach(closePlayers);

function joinOnRawSocket(page: Page, code: string, name: string) {
  return page.evaluate(
    async ({ code, name }) => {
      const url = new URL(`/api/socket/${code}`, window.location.href);

      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const socket = new WebSocket(url);

      await new Promise((resolve) => {
        socket.addEventListener("open", resolve);
      });
      const ack = new Promise<{ ok: boolean; error?: { code: string } }>(
        (resolve) => {
          socket.addEventListener("message", (message) => {
            const data = String(message.data);

            if (data.includes('"type":"ack"')) {
              resolve(JSON.parse(data).result);
            }
          });
        },
      );

      socket.send(
        JSON.stringify({ id: 1, event: "room:join", payload: { name } }),
      );
      const result = await ack;

      socket.close();

      return { ok: result.ok, code: result.error?.code ?? null };
    },
    { code, name },
  );
}

const HANGUL_FILLER = String.fromCodePoint(0x31_64);

test("a look-alike of a seated name is refused on room:join, and a different name in another script is seated", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  const code = await createRoom(host.page, "White Cloak");
  const guest = await newPlayer(browser);

  await guest.page.goto("/api/health");

  expect(await joinOnRawSocket(guest.page, code, "white cloαk")).toEqual({
    ok: false,
    code: "NAME_TAKEN",
  });
  expect(await joinOnRawSocket(guest.page, code, "White Clоak")).toEqual({
    ok: false,
    code: "NAME_TAKEN",
  });
  expect(await joinOnRawSocket(guest.page, code, "WΗITE CLOAK")).toEqual({
    ok: false,
    code: "NAME_TAKEN",
  });
  expect(
    await joinOnRawSocket(guest.page, code, `White Cloak${HANGUL_FILLER}`),
  ).toEqual({
    ok: false,
    code: "NAME_TAKEN",
  });
  expect(await joinOnRawSocket(guest.page, code, "Иван")).toEqual({
    ok: true,
    code: null,
  });
  await expect(players(host.page)).toHaveCount(2);
});
