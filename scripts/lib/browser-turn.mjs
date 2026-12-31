import { connect, createServer } from "node:net";

export const TURN_PORT = 8377;
const GREETING = "avalon-browser-suite ";
const EMPTY_TRIES = 5;
const EMPTY_PAUSE_MS = 100;
const FOCUSING = new Set([
  "-g",
  "--grep",
  "--list",
  "--last-failed",
  "--only-changed",
  "--test-list",
  "--ui",
  "--ui-host",
  "--ui-port",
  "--debug",
  "-h",
  "--help",
]);
const TAKES_VALUE = new Set([
  "--add-reporter",
  "--browser",
  "-c",
  "--config",
  "-G",
  "--grep-invert",
  "--global-timeout",
  "-j",
  "--workers",
  "--last-failed-file",
  "--max-failures",
  "--output",
  "--repeat-each",
  "--reporter",
  "--retries",
  "--run-agents",
  "--shard",
  "--test-list-invert",
  "--timeout",
  "--trace",
  "--tsconfig",
  "--update-source-method",
]);
const MAY_TAKE_VALUE = new Set(["--shuffle", "-u", "--update-snapshots"]);

function optionName(arg) {
  return arg.startsWith("--") ? arg.split("=", 1)[0] : arg.slice(0, 2);
}

function isOption(arg) {
  return /^-./.test(arg ?? "");
}

export function isFocused(args) {
  for (let at = 0; at < args.length; at += 1) {
    const arg = args[at];

    if (arg === "--") {
      return at + 1 < args.length;
    }

    if (!isOption(arg)) {
      return true;
    }

    const name = optionName(arg);

    if (FOCUSING.has(name)) {
      return true;
    }

    const valueInside = arg !== name;

    if (!valueInside && TAKES_VALUE.has(name)) {
      at += 1;
    } else if (!valueInside && MAY_TAKE_VALUE.has(name)) {
      at += args[at + 1] !== undefined && !isOption(args[at + 1]) ? 1 : 0;
    } else if (!valueInside && name === "--project") {
      while (args[at + 1] !== undefined && !isOption(args[at + 1])) {
        at += 1;
      }
    }
  }

  return false;
}

export function needsTurn({ whole, args }, env = process.env) {
  return !env.CI && (whole || !isFocused(args));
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
      finish(greeted() ? "free" : heard === "" ? "empty" : "stranger"),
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

  let empty = 0;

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

    empty = outcome === "empty" ? empty + 1 : 0;

    if (outcome === "empty" && empty < EMPTY_TRIES) {
      await new Promise((resolve) => {
        setTimeout(resolve, EMPTY_PAUSE_MS);
      });
      continue;
    }

    if (outcome === "stranger" || outcome === "empty") {
      return withoutTurn(`another program uses port ${port}`);
    }

    if (outcome === "timeout") {
      return withoutTurn(
        `still waiting after ${Math.round(limitMs / 60_000)} minutes`,
      );
    }
  }
}
