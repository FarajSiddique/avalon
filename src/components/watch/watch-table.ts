import type { SeatMark } from "@/components/stage/stage-tags";
import type { PlayerId, WatchGameView } from "@/shared/views";
import type { WatchReveal } from "./use-watch-reveal";
import type { TrackState } from "./watch-track";

export function heldTrack(
  game: WatchGameView,
  reveal: WatchReveal | null,
): TrackState {
  if (reveal?.kind === "vote") {
    const counted = reveal.record.approved ? reveal.tallied : reveal.pipped;

    return {
      quests: reveal.after.quests,
      score: reveal.after.score,
      rejections: counted ? reveal.after.rejections : reveal.before.rejections,
    };
  }

  if (reveal?.kind === "quest") {
    const { after, before } = reveal;

    return {
      quests: reveal.settled ? after.quests : before.quests,
      score: reveal.scored ? after.score : before.score,
      rejections: after.rejections,
    };
  }

  return game;
}

export interface Shown {
  leaderId: PlayerId | null;
  teamIds: ReadonlyArray<PlayerId>;
}

export function shownTeam(
  game: WatchGameView,
  reveal: WatchReveal | null,
): Shown {
  const { phase } = game;

  if (reveal?.kind === "vote" && !reveal.crowned) {
    return { leaderId: reveal.record.leaderId, teamIds: reveal.record.team };
  }

  if (reveal?.kind === "quest" && !reveal.scored) {
    return { leaderId: game.leaderId, teamIds: reveal.quest.team ?? [] };
  }

  switch (phase.name) {
    case "team_building":
      return { leaderId: game.leaderId, teamIds: phase.draftIds };
    case "team_vote":
    case "quest":
      return { leaderId: game.leaderId, teamIds: phase.teamIds };
    case "role_reveal":
      return { leaderId: game.leaderId, teamIds: [] };
    case "lady":
    case "assassination":
    case "game_over":
      return { leaderId: null, teamIds: [] };
  }
}

function statusFor(
  game: WatchGameView,
  id: PlayerId,
  connected: boolean,
  reveal: WatchReveal | null,
): SeatMark["status"] {
  const { phase } = game;

  if (reveal?.kind === "vote") {
    return reveal.turned ? (reveal.record.votes[id] ?? "voted") : "voted";
  }

  if (reveal?.kind === "quest" && !reveal.scored) {
    return connected ? undefined : "away";
  }

  if (!connected) {
    return "away";
  }

  switch (phase.name) {
    case "role_reveal":
      return phase.confirmedIds.includes(id) ? "ready" : "waiting";
    case "team_building":
      return phase.draftIds.includes(id)
        ? "chosen"
        : id === game.leaderId
          ? "choosing"
          : undefined;
    case "team_vote":
      return phase.votedIds.includes(id) ? "voted" : "waiting";
    case "quest":
    case "lady":
    case "assassination":
    case "game_over":
      return undefined;
  }
}

export function watchMarks(
  game: WatchGameView,
  players: ReadonlyArray<{ id: PlayerId; connected: boolean }>,
  reveal: WatchReveal | null,
  ladyPassed: boolean,
): Record<PlayerId, SeatMark> {
  const { phase } = game;
  const shown = shownTeam(game, reveal);
  const card = reveal?.kind === "vote" || reveal?.kind === "quest";
  const over = phase.name === "game_over" ? phase : null;
  const turned = reveal?.kind === "ending" ? reveal.turned : !card;

  return Object.fromEntries(
    players.map((p): [PlayerId, SeatMark] => [
      p.id,
      {
        leader: p.id === shown.leaderId,
        chosen: shown.teamIds.includes(p.id),
        status: statusFor(game, p.id, p.connected, reveal),
        role: over && turned ? over.roles[p.id] : undefined,
        lady:
          !over && p.id === game.ladyHolderId
            ? phase.name === "lady"
              ? "glow"
              : ladyPassed
                ? "pass"
                : "still"
            : undefined,
      },
    ]),
  );
}
