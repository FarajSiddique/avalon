import { connect, createServer } from "node:net";

export const TURN_PORT = 8377;
const GREETING = "avalon-browser-suite ";
const FOCUSED =
  /^(?:-g|-gv|--list|--ui|--debug|--last-failed|--grep(?:=.*)?|--grep-invert(?:=.*)?|--help)$|\.(?:e2e|shots)\.ts(?::\d+)*$/;

export function needsTurn({ whole, args }, env = process.env) {
  return !env.CI && (whole || !args.some((arg) => FOCUSED.test(arg)));
}

function hold(port, label) {
  return new Promise((resolve) => {
    const waiting = new Set();
    const server = createServer((socket) => {
      waiting.add(socket);
      socket.on("error", () => {});
      socket.on("close", () => waiting.delete(socket));
      socket.write(`${GREETING}${label}\n`);
    });

    server.once("error", (error) => resolve({ error: error.code }));
    server.listen({ port, host: "127.0.0.1", exclusive: true }, () => {
      server.unref();
      resolve({
        release: () => {
          server.close();

          for (const socket of waiting) {
            socket.destroy();
          }
        },
      });
    });
  });
}

function untilFree(port, ms, onHolder) {
  return new Promise((resolve) => {
    let heard = "";
    const socket = connect({ port, host: "127.0.0.1" });
    const greeted = () => heard.startsWith(GREETING);

    const finish = (outcome) => {
      clearTimeout(greetingTimer);
      clearTimeout(limit);
      socket.destroy();
      resolve(outcome);
    };

    const greetingTimer = setTimeout(() => {
      if (!greeted()) {
        finish("stranger");
      }
    }, 2000);
    const limit = setTimeout(() => finish("timeout"), ms);

    socket.on("data", (chunk) => {
      const first = !heard.includes("\n");

      heard += chunk;

      if (first && heard.includes("\n") && greeted()) {
        onHolder(heard.slice(GREETING.length).trim());
      }
    });
    socket.on("error", () => {});
    socket.on("close", () =>
      finish(heard === "" || greeted() ? "free" : "stranger"),
    );
  });
}

export async function takeTurn({
  label,
  port = TURN_PORT,
  limitMs = 45 * 60_000,
  say = console.error,
}) {
  const deadline = Date.now() + limitMs;

  const withoutTurn = (why) => {
    say(`browser suite: ${why}, so this run starts without a turn`);

    return () => {};
  };

  for (;;) {
    const { release, error } = await hold(port, label);

    if (release) {
      return release;
    }

    if (error !== "EADDRINUSE") {
      return withoutTurn(`cannot open port ${port} (${error})`);
    }

    const outcome = await untilFree(
      port,
      Math.max(0, deadline - Date.now()),
      (holder) => say(`browser suite: waiting for ${holder}`),
    );

    if (outcome === "stranger") {
      return withoutTurn(`another program uses port ${port}`);
    }

    if (outcome === "timeout") {
      return withoutTurn(
        `still waiting after ${Math.round(limitMs / 60_000)} minutes`,
      );
    }
  }
}
