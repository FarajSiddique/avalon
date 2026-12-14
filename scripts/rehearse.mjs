#!/usr/bin/env node

import { emitKeypressEvents } from "node:readline";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { SEAT_KEY_PREFIX } from "../src/client/storage-keys.ts";
import { ROLES } from "../src/shared/roles.ts";
import { must, openSeat } from "./lib/play-to-reset.mjs";

const BOT_NAMES = [
  "Wren",
  "Ansel",
  "Bram",
  "Cora",
  "Dov",
  "Esme",
  "Fitz",
  "Gale",
  "Hugo",
];
const TICK_MS = 250;
const PING_MS = 20_000;

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:3000" },
    seats: { type: "string", default: "10" },
  },
});
const base = values.url.replace(/\/+$/, "");
const seatCount = Number(values.seats);

if (!Number.isInteger(seatCount) || seatCount < 5 || seatCount > 10) {
  console.error("--seats must be a whole number from 5 to 10.");
  process.exit(1);
}

const say = (line) => process.stdout.write(`${line}\n`);

async function createRoomAsHost() {
  const browser = await chromium.launch();

  try {
    const page = await browser.newPage();

    await page.goto(base);
    await page.getByRole("textbox", { name: "Your name" }).fill(BOT_NAMES[0]);
    await page.getByRole("button", { name: "Create a room" }).click();
    const code = await page
      .getByTestId("room-code")
      .innerText({ timeout: 60_000 });
    const token = await page.evaluate(
      (key) => window.localStorage.getItem(key),
      `${SEAT_KEY_PREFIX}${code}`,
    );

    if (!token) {
      throw new Error("The room was made but no seat token was stored.");
    }

    return { code, token };
  } finally {
    await browser.close();
  }
}

const { code, token } = await createRoomAsHost();
const host = await openSeat(base, code);

await must(host, "room:resume", { token });
const bots = [host];

for (const name of BOT_NAMES.slice(1, seatCount - 1)) {
  const seat = await openSeat(base, code);

  await must(seat, "room:join", { name });
  await must(seat, "lobby:ready", { ready: true });
  bots.push(seat);
}

setInterval(() => {
  for (const bot of bots) {
    bot.socket.send("ping");
  }
}, PING_MS).unref();

say("");
say(`Room ${code}, ${seatCount - 1} bots seated.`);
say(`Open this on the phone and join as the last player:`);
say(`  ${base}/room/${code}?stats=1`);
say("Keys: c = continue after the team-building reading,");
say("m = Assassin names Merlin, d = names a decoy,");
say("r = back to the lobby after the game, q = quit.");
say("");

const botIds = () => new Set(bots.map((bot) => bot.view?.you.id));
const botById = (id) => bots.find((bot) => bot.view?.you.id === id);
const phoneId = () =>
  host.view?.players.find((player) => !botIds().has(player.id))?.id ?? null;

const told = new Set();
const sent = new Set();
let game = 0;
let pendingKey = null;

function tell(key, line) {
  if (!told.has(key)) {
    told.add(key);
    say(line);
  }
}

async function attempt(key, bot, event, payload) {
  if (sent.has(key)) {
    return false;
  }

  sent.add(key);

  try {
    await must(bot, event, payload);

    return true;
  } catch (error) {
    sent.delete(key);
    say(`  ${String(error)}`);

    return false;
  }
}

function sendOnce(key, bot, payload) {
  void attempt(key, bot, "game:action", payload);
}

function goodBotIds() {
  return bots.flatMap((bot) =>
    bot.view?.you.alignment === "good" ? [bot.view.you.id] : [],
  );
}

function questTeam(size) {
  const goods = goodBotIds();
  const others = bots.flatMap((bot) =>
    bot.view && !goods.includes(bot.view.you.id) ? [bot.view.you.id] : [],
  );

  return [...goods, ...others].slice(0, size);
}

async function startGame() {
  if (await attempt(`start:${game}`, host, "lobby:start", null)) {
    say(`Game ${game + 1} started.`);
  }
}

async function backToLobby() {
  if (await attempt(`reset:${game}`, host, "room:reset", null)) {
    game += 1;

    for (const bot of bots.slice(1)) {
      await must(bot, "lobby:ready", { ready: true });
    }
  }
}

function merlinId() {
  const merlin = bots.find((bot) => bot.view?.you.role === "merlin");

  return merlin ? merlin.view.you.id : phoneId();
}

function decoyId(candidates) {
  const merlin = merlinId();
  const goods = new Set(goodBotIds());

  return (
    candidates.find((id) => id !== merlin && goods.has(id)) ??
    candidates.find((id) => id !== merlin)
  );
}

function lobbyStep(view) {
  const players = view.players.length;

  if (players < seatCount) {
    tell(
      `wait:${game}`,
      `Waiting for the phone to join (${players} of ${seatCount}).`,
    );

    return;
  }

  if (view.startBlockers.length > 0) {
    tell(`ready:${game}`, "Phone joined. Tap Ready on the phone.");

    return;
  }

  void startGame();
}

function gameStep(view) {
  const phase = view.phase;
  const round = `${game}:${view.questIndex}:${view.proposals.length}`;

  if (phase.name === "role_reveal") {
    for (const bot of bots) {
      const own = bot.view?.phase;

      if (own?.name === "role_reveal" && !own.youConfirmed) {
        sendOnce(`confirm:${game}:${bot.view.you.id}`, bot, {
          type: "confirm_role",
        });
      }
    }

    tell(`role:${game}`, "Confirm your role on the phone.");
  } else if (phase.name === "team_building") {
    const leader = botById(view.leaderId);

    const reading = view.questIndex === 0 && view.proposals.length === 0;

    if (leader && reading && !sent.has(`held:${game}`)) {
      tell(
        `hold:${game}`,
        "Team building: take the reading on the phone, then press c to continue.",
      );

      if (pendingKey === "c") {
        pendingKey = null;
        sent.add(`held:${game}`);
      }
    } else if (leader) {
      sendOnce(`propose:${round}`, leader, {
        type: "propose_team",
        playerIds: questTeam(phase.teamSize),
      });
    } else {
      tell(
        `lead:${round}`,
        `Quest ${view.questIndex + 1}: you lead. Pick any team on the phone.`,
      );
    }
  } else if (phase.name === "team_vote") {
    for (const bot of bots) {
      if (
        bot.view?.phase.name === "team_vote" &&
        bot.view.phase.yourVote === null
      ) {
        sendOnce(`vote:${round}:${bot.view.you.id}`, bot, {
          type: "vote",
          vote: "approve",
        });
      }
    }

    tell(`vote:${round}`, `Quest ${view.questIndex + 1}: vote on the phone.`);
  } else if (phase.name === "quest") {
    for (const bot of bots) {
      const own = bot.view?.phase;

      if (own?.name === "quest" && own.onTeam && own.yourCard === null) {
        sendOnce(`card:${round}:${bot.view.you.id}`, bot, {
          type: "play_card",
          card: "success",
        });
      }
    }

    if (phase.teamIds.includes(phoneId())) {
      tell(`card:${round}`, "You are on the quest. Play a card on the phone.");
    }
  } else if (phase.name === "lady") {
    const holder = botById(phase.holderId);

    if (holder) {
      sendOnce(`lady:${round}`, holder, {
        type: "lady_examine",
        targetId: phase.eligibleIds[0],
      });
    }
  } else if (phase.name === "assassination") {
    assassinationStep();
  } else if (phase.name === "game_over") {
    const winner = phase.winner === "good" ? "Good" : "Evil";

    tell(
      `over:${game}`,
      `Game over: ${winner} wins (${phase.reason}). Press r to play again or q to quit.`,
    );

    if (pendingKey === "r") {
      pendingKey = null;
      void backToLobby();
    }
  }
}

function assassinationStep() {
  const assassin = bots.find(
    (bot) =>
      bot.view?.phase.name === "assassination" &&
      "assassinId" in bot.view.phase,
  );

  if (!assassin) {
    tell(
      `assassin:${game}`,
      "You are the Assassin. Name someone on the phone.",
    );

    return;
  }

  tell(
    `assassin:${game}`,
    "Assassination. Press m to name Merlin or d to name a decoy.",
  );

  if (pendingKey !== "m" && pendingKey !== "d") {
    return;
  }

  const candidates = assassin.view.phase.candidateIds;
  const targetId = pendingKey === "m" ? merlinId() : decoyId(candidates);
  const target = host.view.players.find((player) => player.id === targetId);
  const role =
    bots.find((bot) => bot.view?.you.id === targetId)?.view.you.role ??
    (targetId === merlinId() ? "merlin" : null);

  pendingKey = null;
  say(
    `Naming ${target?.name ?? "the phone"} (${role ? ROLES[role].name : "a role only the phone knows"}).`,
  );
  sendOnce(`assassinate:${game}`, assassin, { type: "assassinate", targetId });
}

if (process.stdin.isTTY) {
  emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
}

process.stdin.on("data", (chunk) => {
  const key = String(chunk).trim().toLowerCase().at(-1);

  if (key === "q" || chunk.includes(3)) {
    for (const bot of bots) {
      bot.socket.close();
    }

    process.exit(0);
  }

  if (key === "c" || key === "m" || key === "d" || key === "r") {
    pendingKey = key;
  }
});

setInterval(() => {
  const view = host.view;

  if (!view) {
    return;
  }

  if (view.stage === "lobby") {
    lobbyStep(view);
  } else {
    gameStep(view);
  }
}, TICK_MS);
