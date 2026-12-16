import { useId, useMemo, useState, type ReactNode } from "react";
import type { RoomClient } from "@/client/room-client";
import { play, type CueName } from "@/client/sound";
import { useChangeCue } from "@/client/use-change-cue";
import { useCountCues } from "@/client/use-count-cues";
import { useReducedMotion } from "@/client/use-reduced-motion";
import { useTurnClock } from "@/client/use-turn-clock";
import { useTurnTitle } from "@/client/use-turn-title";
import { listNames } from "@/shared/copy";
import type { GameView, PlayerId, TurnTimeout, Vote } from "@/shared/views";
import { IconApprove, IconArrowRight, IconReject } from "@/components/ui/icons";
import { numberWord, playerName, playerNames } from "@/components/lobby/names";
import { useStagePlayers } from "@/components/stage/stage-context";
import type { SeatMark } from "@/components/stage/stage-tags";
import type { TablePlay } from "@/components/three/types";
import { turnLine, turnTitle, waitingIds, waitingLine } from "./game-words";
import { LockedNote } from "./locked-note";
import { TableShell } from "./table-shell";
import { TeamList } from "./team-list";
import { useLeaderDraft, type LeaderDraft } from "./use-leader-draft";
import { useTablePlayers } from "./use-table-players";
import { cardsFromKey, cardsKey } from "./quest-cards";
import { gatherAt, questShot, trackFromKey, trackKey } from "./track-play";
import { QuestHandPanel } from "./quest-hand-panel";
import { QuestRevealCard } from "./quest-reveal-card";
import { useQuestHand } from "./use-quest-hand";
import { LadyAnswerCard } from "./lady-answer-card";
import { LadyLineCard } from "./lady-line-card";
import type { CardReveal, TableReveal } from "./use-table-reveal";
import { VoteRevealCard } from "./vote-reveal-card";
import { tallyOf } from "./vote-history";
import { TimeoutNotice } from "./timeout-notice";
import { TurnTimer } from "./turn-timer";
import { PanelFoldBar } from "./panel-fold-bar";
import { usePanelFold } from "./use-panel-fold";
import { useWide } from "@/client/use-wide";
import { CutText } from "./cut-text";
import {
  TIMES_UP_HINT,
  announceLine,
  cardsPlayedLine,
  cardsWaitingLine,
  countdownTitle,
  leadNotice,
  timerLabel,
  timerStage,
} from "./timer-words";

type LeadTimeout = Extract<TurnTimeout, { kind: "lead" }>;

function isLead(timeout: TurnTimeout): timeout is LeadTimeout {
  return timeout.kind === "lead";
}

export type TablePhase = Extract<
  GameView["phase"],
  { name: "team_building" | "team_vote" | "quest" }
>;

const FOLD_NAMES: Record<TablePhase["name"], string> = {
  team_building: "the team pick",
  team_vote: "the vote",
  quest: "the quest",
};

const STEP_LABELS: Record<TablePhase["name"], string> = {
  team_building: "Team proposal",
  team_vote: "Team vote",
  quest: "Quest cards",
};

function teamOf(
  phase: TablePhase,
  draft: LeaderDraft,
): ReadonlyArray<PlayerId> {
  return phase.name === "team_building" ? draft.ids : phase.teamIds;
}

function marksFor(
  view: GameView,
  phase: TablePhase,
  team: ReadonlyArray<PlayerId>,
  shown: { leaderId: PlayerId; team: ReadonlyArray<PlayerId> },
  playedIds: ReadonlyArray<PlayerId>,
  reveal: CardReveal | null,
  passed: boolean,
  hurry: ReadonlySet<PlayerId>,
): Record<PlayerId, SeatMark> {
  return Object.fromEntries(
    view.players.map((p): [PlayerId, SeatMark] => {
      let status: SeatMark["status"];

      if (reveal?.kind === "vote") {
        status = reveal.turned
          ? (reveal.record.votes[p.id] ?? "voted")
          : "voted";
      } else if (reveal?.kind === "quest" && !reveal.scored) {
        status = p.connected ? undefined : "away";
      } else {
        if (phase.name === "team_vote") {
          status = phase.votedIds.includes(p.id) ? "voted" : "waiting";
        } else if (
          phase.name === "quest" &&
          phase.playedIds !== undefined &&
          phase.teamIds.includes(p.id)
        ) {
          status = playedIds.includes(p.id) ? "played" : "waiting";
        } else if (phase.name === "team_building") {
          status = team.includes(p.id)
            ? "chosen"
            : p.id === view.leaderId
              ? "choosing"
              : undefined;
        }

        if (!p.connected) {
          status = "away";
        }
      }

      return [
        p.id,
        {
          leader: p.id === shown.leaderId,
          chosen: shown.team.includes(p.id),
          status,
          hurry: hurry.has(p.id),
          lady:
            p.id === view.ladyHolderId
              ? passed
                ? "pass"
                : "still"
              : undefined,
        },
      ];
    }),
  );
}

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
  const team = listNames(playerNames(view, teamOf(phase, draft)));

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
        ? {
            title: "Play your card in secret",
            body: `On the quest: ${team}. The cards are shuffled before they turn, so nobody learns whose was whose.`,
          }
        : { title: "The team is choosing", body: `On the quest: ${team}.` };
  }
}

function PrimaryButton({
  children,
  disabled = false,
  wake = false,
  onClick,
}: {
  children: ReactNode;
  disabled?: boolean;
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

function stepCue(phase: TablePhase, reveal: CardReveal | null): CueName | null {
  switch (phase.name) {
    case "team_building":
      return null;
    case "team_vote":
      return "propose";
    case "quest":
      return phase.onTeam && !reveal ? "deal" : null;
  }
}

type HeldQuests = Pick<
  GameView,
  "score" | "questIndex" | "quests" | "rejections"
>;

function heldQuests(view: GameView, reveal: TableReveal | null): HeldQuests {
  if (reveal?.kind === "vote") {
    return {
      ...reveal.after,
      rejections: !(reveal.record.approved ? reveal.tallied : reveal.pipped)
        ? reveal.before.rejections
        : reveal.after.rejections,
    };
  }

  if (reveal?.kind === "quest") {
    const { after, before } = reveal;

    return {
      score: reveal.scored ? after.score : before.score,
      quests: reveal.settled ? after.quests : before.quests,
      questIndex: reveal.settled ? after.questIndex : before.questIndex,
      rejections: after.rejections,
    };
  }

  return view;
}

export function TableScreen({
  view,
  phase,
  client,
  reveal,
  link,
}: {
  view: GameView;
  phase: TablePhase;
  client: RoomClient;
  reveal: TableReveal | null;
  link: number;
}) {
  const card =
    reveal?.kind === "vote" || reveal?.kind === "quest" ? reveal : null;
  const answer = reveal?.kind === "answer" ? reveal : null;
  const line = reveal?.kind === "lady" ? reveal : null;
  const layer = card ?? answer;
  const players = useTablePlayers(view);

  useStagePlayers(players);
  const draft = useLeaderDraft(view, client);
  const round = `${view.questIndex}:${view.proposals.length}`;
  const youLead = view.leaderId === view.you.id;
  const team = teamOf(phase, draft);

  const hand = useQuestHand(view, client);
  const [proposing, setProposing] = useState<string | null>(null);
  const [sent, setSent] = useState<{ round: string; vote: Vote } | null>(null);
  const yourVote =
    phase.name === "team_vote"
      ? (phase.yourVote ?? (sent?.round === round ? sent.vote : null))
      : null;
  const acting =
    phase.name === "team_building"
      ? youLead
      : phase.name === "team_vote"
        ? yourVote === null
        : phase.onTeam && !hand.played;
  const fold = usePanelFold(`${phase.name}:${round}`, acting);
  const foldId = useId();
  const wide = useWide();
  const remaining = useTurnClock(view.turn);
  const reduced = useReducedMotion();
  const seconds = remaining === null ? null : remaining / 1000;
  const stage = seconds === null ? null : timerStage(seconds);
  const timesUp = stage === "zero";
  const counted = phase.name === "quest" && phase.playedIds === undefined;
  const turnKey = view.turn ? String(view.turn.endsAt) : null;
  const [said, setSaid] = useState<{ key: string; line: string } | null>(null);

  if (
    turnKey !== null &&
    stage !== null &&
    stage !== "running" &&
    said?.key !== turnKey
  ) {
    setSaid({ key: turnKey, line: announceLine(phase.name, acting) });
  }

  const announce = said !== null && said.key === turnKey ? said.line : "";
  const phaseKey = `${phase.name}:${round}:${view.leaderId}`;
  const [knownTimeouts, setKnownTimeouts] = useState(view.timeouts.length);
  const [notice, setNotice] = useState<{
    key: string;
    timeout: LeadTimeout;
    rejections: number;
  } | null>(null);

  if (view.timeouts.length !== knownTimeouts) {
    const lead = view.timeouts.slice(knownTimeouts).findLast(isLead);

    setKnownTimeouts(view.timeouts.length);

    if (lead && view.timeouts.length > knownTimeouts) {
      setNotice({ key: phaseKey, timeout: lead, rejections: view.rejections });
    }
  }

  const leadShown = notice !== null && notice.key === phaseKey ? notice : null;
  const shown =
    phase.name === "quest" && phase.playedIds !== undefined
      ? phase.playedIds
      : [];
  const playedIds =
    hand.played && !shown.includes(view.you.id)
      ? [...shown, view.you.id]
      : shown;

  const cards = cardsKey(reveal?.kind === "quest" ? reveal.cards : null);
  const cardsShown = reveal?.kind === "quest" ? reveal.shown : 0;
  const cardsSettled = reveal?.kind === "quest" && reveal.settled;
  const shot =
    reveal?.kind === "quest"
      ? questShot(reveal.settled)
      : phase.name === "quest" && !card
        ? "team"
        : "table";
  const voteHeld =
    reveal?.kind === "vote" && !reveal.crowned ? reveal.record : null;
  const questHeld =
    reveal?.kind === "quest" && !reveal.scored ? reveal.quest : null;
  const shownLeader = voteHeld ? voteHeld.leaderId : view.leaderId;
  const shownTeam = voteHeld
    ? voteHeld.team
    : questHeld
      ? (questHeld.team ?? [])
      : team;
  const teamKey = shownTeam.join(",");
  const skipped = card?.skipped ?? false;
  const quests = heldQuests(view, reveal);
  const track = trackKey(quests.quests, quests.rejections, false);
  const gather = gatherAt(reveal?.kind === "quest" ? reveal : null);
  const landed = reveal?.kind === "quest" && reveal.landed;
  const scene = useMemo<TablePlay>(
    () => ({
      shot,
      leaderId: shownLeader,
      teamIds: teamKey ? teamKey.split(",") : [],
      cards: cardsFromKey(cards),
      cardsShown,
      cardsSettled,
      skipped,
      track: trackFromKey(track),
      gather,
      landed,
    }),
    [
      shot,
      shownLeader,
      teamKey,
      cards,
      cardsShown,
      cardsSettled,
      skipped,
      track,
      gather,
      landed,
    ],
  );
  const hurry = new Set<PlayerId>(
    stage === "last" && !card
      ? phase.name === "team_building"
        ? [view.leaderId]
        : phase.name === "team_vote"
          ? view.players
              .map((p) => p.id)
              .filter(
                (id) =>
                  !phase.votedIds.includes(id) &&
                  !(id === view.you.id && yourVote),
              )
          : counted
            ? []
            : phase.teamIds.filter((id) => !playedIds.includes(id))
      : [],
  );
  const marks = marksFor(
    view,
    phase,
    team,
    { leaderId: shownLeader, team: shownTeam },
    playedIds,
    card,
    line !== null,
    hurry,
  );
  const words = stepWords(view, phase, draft);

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
  const cardsIn =
    phase.name === "quest"
      ? Math.min(
          phase.teamIds.length,
          phase.playedCount + (hand.played && phase.yourCard === null ? 1 : 0),
        )
      : 0;
  const othersPlayed = counted
    ? phase.name === "quest"
      ? phase.playedCount - (phase.yourCard === null ? 0 : 1)
      : 0
    : playedIds.filter((id) => id !== view.you.id).length;

  useChangeCue(
    `${phase.name}:${round}${phase.name === "quest" && card ? ":reveal" : ""}`,
    link,
    stepCue(phase, card),
  );
  useCountCues(othersVoted, link, "vote-in");
  useCountCues(othersPlayed, link, "card-in");
  useCountCues(away, link, "away", "back");
  useTurnTitle(
    countdownTitle(turnTitle(view), acting && !card ? seconds : null),
  );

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
  } else if (counted) {
    status = cardsWaitingLine(phase.teamIds.length - cardsIn);
  } else {
    status = [
      `${playedIds.length} of ${phase.teamIds.length} have played.`,
      waitingLine(
        view,
        phase.teamIds.filter((id) => !playedIds.includes(id)),
      ),
    ]
      .filter(Boolean)
      .join(" ");
  }

  const statusLine = (
    <p
      role="status"
      aria-live="polite"
      className="text-center text-base font-bold"
      data-waiting=""
    >
      <CutText view={view} text={status} />
    </p>
  );

  let controls: ReactNode = null;
  let peekAction: ReactNode;

  if (phase.name === "team_building" && youLead) {
    const button = (
      <PrimaryButton
        key={draft.complete ? "complete" : "picking"}
        disabled={!draft.complete || proposing === round || timesUp}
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
      <VoteChoices disabled={sent?.round === round || timesUp} onVote={cast} />
    );
    peekAction = controls;
  } else if (phase.name === "quest" && phase.onTeam) {
    controls = (
      <QuestHandPanel
        hand={hand}
        mustSucceed={view.you.alignment === "good"}
        disabled={timesUp}
      />
    );
    peekAction = hand.played ? controls : undefined;
  }

  const timesUpHint =
    timesUp && acting && controls ? (
      <p className="text-ink-muted text-center text-base" data-times-up="">
        {TIMES_UP_HINT}
      </p>
    ) : null;
  const total = (view.settings.turnTimer ?? 0) * 1000;
  const timerProps =
    remaining !== null && seconds !== null && total > 0
      ? {
          remaining,
          total,
          label: timerLabel(view, phase.name, acting, seconds),
          stepped: reduced,
        }
      : null;
  const timer = timerProps ? <TurnTimer {...timerProps} /> : null;
  const leadWords = leadShown
    ? leadNotice(view, leadShown.timeout, leadShown.rejections)
    : null;
  const leadCard = leadWords ? (
    <div className="mb-3">
      <TimeoutNotice
        kind="lead"
        line={leadWords.line}
        detail={leadWords.rejection}
      >
        <button
          type="button"
          className="sl-btn sl-btn--ghost mt-2 min-h-11 w-full"
          onClick={() => setNotice(null)}
        >
          Continue
        </button>
      </TimeoutNotice>
    </div>
  ) : null;

  const stepPanel = (
    <>
      {leadCard}
      <h2 className="font-display text-xl leading-tight font-medium">
        <CutText view={view} text={words.title} />
      </h2>
      <p className="mt-0.5 text-base leading-snug">
        <CutText view={view} text={words.body} />
      </p>
      {phase.name === "team_vote" ? (
        <p className="text-ink-muted mt-1 text-base leading-snug">
          Votes stay hidden until everyone has voted, then all show at once.
        </p>
      ) : null}
      {counted && phase.name === "quest" ? (
        <p
          className="mt-1 text-base leading-snug font-bold"
          data-cards-played=""
        >
          {cardsPlayedLine(cardsIn, phase.teamIds.length)}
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

  const revealActions = layer ? (
    <>
      {layer.moving ? (
        <button
          type="button"
          className="sl-btn sl-btn--ghost w-full"
          onClick={layer.skip}
        >
          Skip
        </button>
      ) : null}
      <PrimaryButton onClick={layer.close}>Continue</PrimaryButton>
    </>
  ) : null;
  let revealPeek: { title: string; state: string } | null = answer
    ? { title: "The Lady’s answer", state: "For your eyes only" }
    : null;

  if (reveal?.kind === "vote") {
    const tally = tallyOf(reveal.record).text;

    revealPeek = {
      title: "The vote",
      state: reveal.turned ? tally : "The votes turn over together",
    };
  } else if (reveal?.kind === "quest") {
    revealPeek = {
      title: "The quest",
      state: reveal.settled
        ? `${reveal.quest.status === "fail" ? "Quest failed" : "Quest succeeded"}. Good ${quests.score.good}, Evil ${quests.score.evil}`
        : "The cards turn over",
    };
  }

  const peekState =
    phase.name === "quest" && hand.toPlay
      ? "Pull up to play yours"
      : status || words.body;
  const foldable = !wide && !layer && !leadShown && !line;
  const bar = foldable ? (
    <PanelFoldBar
      view={view}
      name={FOLD_NAMES[phase.name]}
      controls={foldId}
      folded={fold.folded}
      yours={acting}
      onToggle={fold.toggle}
      timer={timerProps}
      title={words.title}
      state={peekState}
    />
  ) : (
    timer
  );

  return (
    <TableShell
      step={phase.name}
      heading={{
        eyebrow: `Quest ${view.questIndex + 1} · ${STEP_LABELS[phase.name]}`,
        title: words.title,
        line: (
          <span data-turn-line="">
            <CutText view={view} text={turnLine(view)} />
          </span>
        ),
      }}
      view={view}
      players={players}
      play={scene}
      marks={marks}
      pickable={draft.toggle !== null}
      onPick={draft.toggle ?? undefined}
      quests={quests}
      proposals={
        reveal?.kind === "vote" && !reveal.turned
          ? reveal.before.proposals
          : (card?.after ?? view).proposals
      }
      spun={reveal?.kind === "vote" && !reveal.record.approved && reveal.pipped}
      settled={
        reveal?.kind === "quest" && reveal.settled ? reveal.index : undefined
      }
      bumped={
        reveal?.kind === "quest" && reveal.scored
          ? reveal.quest.status === "fail"
            ? "evil"
            : "good"
          : undefined
      }
      rootProps={
        layer
          ? {
              onPointerDown: layer.moving ? layer.skip : undefined,
              "data-skip": !layer.moving,
            }
          : undefined
      }
      timer={bar}
      announce={announce}
      fold={foldable ? { id: foldId, folded: fold.folded } : undefined}
      peek={
        layer && revealPeek
          ? {
              ...revealPeek,
              action: (
                <PrimaryButton onClick={layer.close}>Continue</PrimaryButton>
              ),
              timer,
            }
          : {
              title: words.title,
              state: peekState,
              action: peekAction,
              timer,
            }
      }
      panel={
        reveal?.kind === "vote" ? (
          <VoteRevealCard view={view} reveal={reveal} />
        ) : reveal?.kind === "quest" ? (
          <QuestRevealCard view={view} reveal={reveal} />
        ) : answer ? (
          <LadyAnswerCard
            view={view}
            targetId={answer.targetId}
            alignment={answer.alignment}
          />
        ) : (
          <>
            {line ? <LadyLineCard view={view} reveal={line} /> : null}
            {stepPanel}
          </>
        )
      }
      actions={
        layer ? (
          revealActions
        ) : (
          <>
            {statusLine}
            {controls}
            {timesUpHint}
          </>
        )
      }
    />
  );
}
