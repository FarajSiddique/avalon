import { useMemo, useState, type ReactNode } from "react";
import type { RoomClient } from "@/client/room-client";
import { play, type CueName } from "@/client/sound";
import { useChangeCue } from "@/client/use-change-cue";
import { useCountCues } from "@/client/use-count-cues";
import { useTurnTitle } from "@/client/use-turn-title";
import type { GameView, PlayerId, Vote } from "@/shared/views";
import { IconApprove, IconArrowRight, IconReject } from "@/components/ui/icons";
import {
  joinNames,
  numberWord,
  playerName,
  playerNames,
} from "@/components/lobby/names";
import { useStagePlayers } from "@/components/stage/stage-context";
import type { SeatMark } from "@/components/stage/stage-tags";
import type { TablePlay } from "@/components/three/types";
import { turnLine, turnTitle, waitingIds, waitingLine } from "./game-words";
import { LockedNote } from "./locked-note";
import { TableShell } from "./table-shell";
import { TeamList } from "./team-list";
import { useLeaderDraft, type LeaderDraft } from "./use-leader-draft";
import { useTablePlayers } from "./use-table-players";
import type { VoteReveal } from "./use-vote-reveal";
import { VoteRevealCard } from "./vote-reveal-card";
import { tallyOf } from "./vote-history";

/** The table steps Phase 3 draws. The rest show the holding panel. */
export type TablePhase = Extract<
  GameView["phase"],
  { name: "team_building" | "team_vote" | "quest" }
>;

const STEP_LABELS: Record<TablePhase["name"], string> = {
  team_building: "Team proposal",
  team_vote: "Team vote",
  quest: "Quest cards",
};

/** The team on show: the leader's draft, the proposed team, or the quest's. */
function teamOf(
  phase: TablePhase,
  draft: LeaderDraft,
): ReadonlyArray<PlayerId> {
  return phase.name === "team_building" ? draft.ids : phase.teamIds;
}

/**
 * Each tag's public state: the crown, the team star, Voted or Played.
 * While a vote reveal is open, every tag shows its vote once they turn
 * (all in the same render), and the crown and team stay with the vote's
 * until the crown has flown.
 */
function marksFor(
  view: GameView,
  phase: TablePhase,
  team: ReadonlyArray<PlayerId>,
  reveal: VoteReveal | null,
): Record<PlayerId, SeatMark> {
  const held = reveal && !reveal.crowned ? reveal.record : null;
  const leaderId = held ? held.leaderId : view.leaderId;
  const shownTeam = held ? held.team : team;

  return Object.fromEntries(
    view.players.map((p): [PlayerId, SeatMark] => {
      let status: SeatMark["status"];

      if (reveal) {
        status = reveal.turned
          ? (reveal.record.votes[p.id] ?? "voted")
          : "voted";
      } else {
        if (phase.name === "team_vote") {
          status = phase.votedIds.includes(p.id) ? "voted" : "waiting";
        } else if (phase.name === "quest" && phase.teamIds.includes(p.id)) {
          status = phase.playedIds.includes(p.id) ? "played" : "waiting";
        } else if (phase.name === "team_building") {
          status = team.includes(p.id)
            ? "chosen"
            : p.id === view.leaderId
              ? "choosing"
              : undefined;
        }

        // Away wins over a step's state: the game waits for them.
        if (!p.connected) {
          status = "away";
        }
      }

      return [
        p.id,
        {
          leader: p.id === leaderId,
          chosen: shownTeam.includes(p.id),
          status,
        },
      ];
    }),
  );
}

/** The step's title and one line of what is happening, in public words. */
interface StepWords {
  title: string;
  body: string;
}

function stepWords(
  view: GameView,
  phase: TablePhase,
  draft: LeaderDraft,
): StepWords {
  const leader = playerName(view, view.leaderId);
  const youLead = view.leaderId === view.you.id;
  const quest = view.questIndex + 1;
  const team = joinNames(playerNames(view, teamOf(phase, draft)));

  switch (phase.name) {
    case "team_building":
      return youLead
        ? {
            title: "Choose your team",
            body: draft.complete
              ? "Tap someone again to take them off."
              : "Tap a player or their name. You may choose yourself.",
          }
        : {
            title: `${leader} is choosing`,
            body: `${leader} picks ${numberWord(phase.teamSize)} players.`,
          };
    case "team_vote":
      return {
        title: "Vote on the team",
        body: `${youLead ? "You propose" : `${leader} proposes`} ${team} for quest ${quest}.`,
      };
    case "quest":
      return phase.onTeam
        ? { title: "Play your card in secret", body: `On the quest: ${team}.` }
        : { title: "The team is choosing", body: `On the quest: ${team}.` };
  }
}

/** The step's main button: full width, with the arrow. */
function PrimaryButton({
  children,
  disabled = false,
  wake = false,
  onClick,
}: {
  children: ReactNode;
  disabled?: boolean;
  /** Bloom once as it wakes: "you can go on now". */
  wake?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`sl-btn sl-btn--primary w-full ${wake ? "sl-wake sl-seq" : ""}`}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
      <IconArrowRight size={18} />
    </button>
  );
}

/** Approve and Reject: a shape, a word and a colour each. */
function VoteChoices({
  disabled,
  onVote,
}: {
  disabled: boolean;
  onVote: (vote: Vote) => void;
}) {
  return (
    <div className="flex gap-3" data-vote-choices="">
      <button
        type="button"
        className="sl-choice sl-choice--approve"
        disabled={disabled}
        onClick={() => onVote("approve")}
      >
        <IconApprove size={28} />
        Approve
      </button>
      <button
        type="button"
        className="sl-choice sl-choice--reject"
        disabled={disabled}
        onClick={() => onVote("reject")}
      >
        <IconReject size={28} />
        Reject
      </button>
    </div>
  );
}

/** "Your vote is locked: Approve." Your own vote, on your own phone only. */
function YourVote({ vote }: { vote: Vote }) {
  const approve = vote === "approve";

  return (
    <LockedNote>
      Your vote is locked:
      <span
        className={`inline-flex items-center gap-1 ${approve ? "text-success" : "text-fail"}`}
      >
        {approve ? <IconApprove size={18} /> : <IconReject size={18} />}
        <span className="text-ink">{approve ? "Approve" : "Reject"}.</span>
      </span>
    </LockedNote>
  );
}

/** The cue as a step opens: the crown for a new leader, `propose` for a vote. */
function stepCue(phase: TablePhase, reveal: VoteReveal | null): CueName | null {
  switch (phase.name) {
    case "team_building":
      // After a rejected vote the reveal flies the crown, with its own cue.
      return reveal ? null : "crown";
    case "team_vote":
      return "propose";
    case "quest":
      return null;
  }
}

/**
 * One table step in the shell: the tags and figures, the quest track and
 * score, Vote history, the turn line, and the step panel with the step's
 * controls: the leader's Team list and Propose, then Approve and Reject.
 * A finished vote shows as a reveal card over the step that follows, until
 * Continue. Quest cards come with Phase 3c.
 */
export function TableScreen({
  view,
  phase,
  client,
  reveal,
}: {
  view: GameView;
  phase: TablePhase;
  client: RoomClient;
  /** The vote reveal open on this phone, if any (see useVoteReveal). */
  reveal: VoteReveal | null;
}) {
  const players = useTablePlayers(view);

  useStagePlayers(players);
  const draft = useLeaderDraft(view, client);
  const round = `${view.questIndex}:${view.proposals.length}`;
  const youLead = view.leaderId === view.you.id;
  const team = teamOf(phase, draft);

  // What the scene shows: the vote's crown and team until the crown flies.
  const held = reveal && !reveal.crowned ? reveal.record : null;
  const leaderId = held ? held.leaderId : view.leaderId;
  // Keyed on the team's ids, not the array: each message is a new array,
  // and a new play makes the scene draw again (see useTablePlayers).
  const teamKey = (held ? held.team : team).join(",");
  const skipped = reveal?.skipped ?? false;
  const scene = useMemo<TablePlay>(
    () => ({
      shot: "table",
      leaderId,
      teamIds: teamKey ? teamKey.split(",") : [],
      cards: null,
      cardsShown: 0,
      skipped,
    }),
    [leaderId, teamKey, skipped],
  );
  const marks = marksFor(view, phase, team, reveal);
  const words = stepWords(view, phase, draft);

  // Sent and not yet answered: the button holds still meanwhile. Your vote
  // shows at once and stays if the room accepts it.
  const [proposing, setProposing] = useState<string | null>(null);
  const [sent, setSent] = useState<{ round: string; vote: Vote } | null>(null);
  const yourVote =
    phase.name === "team_vote"
      ? (phase.yourVote ?? (sent?.round === round ? sent.vote : null))
      : null;

  const propose = () => {
    setProposing(round);
    void client
      .act({ type: "propose_team", playerIds: [...draft.ids] })
      .then((ok) => {
        if (!ok) {
          setProposing(null);
        }
      });
  };

  const cast = (vote: Vote) => {
    // One sound for both votes: a neighbour can hear the phone.
    play("vote-lock");
    setSent({ round, vote });
    void client.act({ type: "vote", vote }).then((ok) => {
      if (!ok) {
        setSent(null);
      }
    });
  };

  const away = view.players.filter((p) => !p.connected).length;
  const othersVoted =
    phase.name === "team_vote"
      ? phase.votedIds.filter((id) => id !== view.you.id).length
      : 0;

  useChangeCue(`${phase.name}:${round}`, stepCue(phase, reveal));
  useCountCues(othersVoted, "vote-in");
  useCountCues(away, "away", "back");
  useTurnTitle(turnTitle(view));

  // The status line: what the step waits on, in words.
  let status: string;

  if (phase.name === "team_building") {
    status = youLead
      ? `${draft.ids.length} of ${phase.teamSize} chosen`
      : waitingLine(view, waitingIds(view));
  } else if (phase.name === "team_vote") {
    const voted = new Set([
      ...phase.votedIds,
      ...(yourVote ? [view.you.id] : []),
    ]);

    status = [
      `${voted.size} of ${view.players.length} have voted.`,
      waitingLine(
        view,
        view.players.map((p) => p.id).filter((id) => !voted.has(id)),
      ),
    ]
      .filter(Boolean)
      .join(" ");
  } else {
    status = waitingLine(view, waitingIds(view));
  }

  const statusLine = (
    <p
      role="status"
      aria-live="polite"
      className="text-center text-base font-bold"
      data-waiting=""
    >
      {status}
    </p>
  );

  // The step's own controls, under its status line.
  let controls: ReactNode = null;
  let peekAction: ReactNode;

  if (phase.name === "team_building" && youLead) {
    const button = (
      <PrimaryButton
        key={draft.complete ? "complete" : "picking"}
        disabled={!draft.complete || proposing === round}
        wake={draft.complete}
        onClick={propose}
      >
        Propose this team
      </PrimaryButton>
    );

    controls = button;
    peekAction = draft.complete ? button : undefined;
  } else if (phase.name === "team_vote") {
    controls = yourVote ? (
      <YourVote vote={yourVote} />
    ) : (
      <VoteChoices disabled={sent?.round === round} onVote={cast} />
    );
    peekAction = controls;
  }

  const stepPanel = (
    <>
      <h2 className="font-display text-xl leading-tight font-medium">
        {words.title}
      </h2>
      <p className="mt-0.5 text-base leading-snug">{words.body}</p>
      {phase.name === "team_vote" ? (
        <p className="text-ink-muted mt-1 text-base leading-snug">
          Votes stay hidden until everyone has voted, then all show at once.
        </p>
      ) : null}
      {phase.name === "team_building" ? (
        <TeamList
          view={view}
          picked={draft.ids}
          onPick={draft.toggle ?? undefined}
        />
      ) : null}
    </>
  );

  // A vote reveal sits over the step until Continue. Picking still works
  // underneath (the tags and figures), and the leader's draft never
  // closes it.
  const revealActions = reveal ? (
    <>
      {reveal.moving ? (
        <button
          type="button"
          className="sl-btn sl-btn--ghost w-full"
          onClick={reveal.skip}
        >
          Skip
        </button>
      ) : null}
      <PrimaryButton onClick={reveal.close}>Continue</PrimaryButton>
    </>
  ) : null;
  const tally = reveal ? tallyOf(reveal.record).text : "";
  const rejectionsShown =
    reveal && !(reveal.record.approved ? reveal.tallied : reveal.pipped)
      ? reveal.before.rejections
      : view.rejections;

  return (
    <TableShell
      step={phase.name}
      heading={{
        eyebrow: `Quest ${view.questIndex + 1} · ${STEP_LABELS[phase.name]}`,
        title: words.title,
        line: <span data-turn-line="">{turnLine(view)}</span>,
      }}
      view={view}
      players={players}
      play={scene}
      marks={marks}
      pickable={draft.toggle !== null}
      onPick={draft.toggle ?? undefined}
      quests={{ ...view, rejections: rejectionsShown }}
      proposals={
        reveal && !reveal.turned ? reveal.before.proposals : view.proposals
      }
      spun={reveal !== null && !reveal.record.approved && reveal.pipped}
      rootProps={
        reveal
          ? {
              // A tap anywhere ends the motion on this phone only.
              onPointerDown: reveal.moving ? reveal.skip : undefined,
              "data-skip": !reveal.moving,
            }
          : undefined
      }
      peek={
        reveal
          ? {
              title: "The vote",
              state: reveal.turned ? tally : "The votes turn over together",
              action: (
                <PrimaryButton onClick={reveal.close}>Continue</PrimaryButton>
              ),
            }
          : {
              title: words.title,
              state: status || words.body,
              action: peekAction,
            }
      }
      panel={
        reveal ? <VoteRevealCard view={view} reveal={reveal} /> : stepPanel
      }
      actions={
        reveal ? (
          revealActions
        ) : (
          <>
            {statusLine}
            {controls}
          </>
        )
      }
    />
  );
}
