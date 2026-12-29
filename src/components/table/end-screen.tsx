import { useMemo, useState, type ReactNode } from "react";
import type { RoomClient } from "@/client/room-client";
import { play } from "@/client/sound";
import { useCountCues } from "@/client/use-count-cues";
import { useReducedMotion } from "@/client/use-reduced-motion";
import { useTurnClock } from "@/client/use-turn-clock";
import { useTurnTitle } from "@/client/use-turn-title";
import { MAX_REJECTIONS } from "@/shared/constants";
import type { ProtocolError } from "@/shared/protocol";
import type { GameView, PlayerId } from "@/shared/views";
import { IconArrowRight, IconEye, IconTarget } from "@/components/ui/icons";
import { useStagePlayers } from "@/components/stage/stage-context";
import type { SeatMark } from "@/components/stage/stage-tags";
import type { TablePlay } from "@/components/three/types";
import { CandidateList } from "./candidate-list";
import {
  assassinationWords,
  endingCaption,
  hostResetLine,
  hostWaitLine,
  nameButton,
  verdictTitle,
} from "./end-words";
import { turnLine, turnTitle, waitingLine } from "./game-words";
import { GameOverPanel } from "./game-over-panel";
import { HoldConfirmButton } from "./hold-confirm-button";
import { RevealAction, RevealActions } from "./reveal-actions";
import { LadyPickList } from "./lady-pick-list";
import {
  examineLabel,
  ladyProblemLine,
  ladyRows,
  ladyTurnWords,
} from "./lady-words";
import { LockedNote } from "./locked-note";
import { cardsFromKey, cardsKey } from "./quest-cards";
import {
  gatherAt,
  questsDecided,
  questShot,
  trackFromKey,
  trackKey,
} from "./track-play";
import { QuestRevealCard } from "./quest-reveal-card";
import { shownView } from "./shown-view";
import { TableShell } from "./table-shell";
import { TimeoutNotice } from "./timeout-notice";
import {
  announceLine,
  countdownTitle,
  leadNotice,
  timerLabel,
  timerStage,
  TIMES_UP_HINT,
} from "./timer-words";
import { TurnTimer } from "./turn-timer";
import type { FinalLead } from "./use-final-lead";
import { useTablePlayers } from "./use-table-players";
import { useLadyPick } from "./use-lady-pick";
import type { Reveal } from "./use-table-reveal";
import { VoteRevealCard } from "./vote-reveal-card";

export type EndPhase = Extract<
  GameView["phase"],
  { name: "lady" | "assassination" | "game_over" }
>;

interface Shown {
  eyebrow: string;
  title: string;
  line: string;
  panel: ReactNode;
  actions: ReactNode;
  peek: { title: string; state: string; action?: ReactNode };
}

function PrimaryButton({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="sl-btn sl-btn--primary w-full"
      onClick={onClick}
    >
      {children}
      <IconArrowRight size={18} />
    </button>
  );
}

function LeaveButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className="sl-btn sl-btn--ghost w-full"
      onClick={onClick}
    >
      Leave room
    </button>
  );
}

function FinalLeadNotice({ view, lead }: { view: GameView; lead: FinalLead }) {
  const words = leadNotice(view, lead, MAX_REJECTIONS);

  return (
    <div className="mb-3">
      <TimeoutNotice kind="lead" line={words.line} detail={words.rejection} />
    </div>
  );
}

function StatusLine({
  children,
  live = true,
}: {
  children: string;
  live?: boolean;
}) {
  return (
    <p
      role={live ? "status" : undefined}
      aria-live={live ? "polite" : undefined}
      className="text-center text-base font-bold"
      data-waiting=""
    >
      {children}
    </p>
  );
}

export function EndScreen({
  view,
  phase,
  client,
  reveal,
  error,
  finalLead = null,
  onward,
  link,
}: {
  view: GameView;
  phase: EndPhase;
  client: RoomClient;
  reveal: Reveal | null;
  error: ProtocolError | null;
  finalLead?: FinalLead | null;
  onward?: () => void;
  link: number;
}) {
  const players = useTablePlayers(view);
  const ending = reveal?.kind === "ending" ? reveal : null;

  useStagePlayers(players);
  useCountCues(
    view.players.filter((p) => !p.connected).length,
    link,
    "away",
    "back",
  );

  const card =
    reveal?.kind === "vote" || reveal?.kind === "quest" ? reveal : null;

  const assassin =
    phase.name === "assassination" && "assassinId" in phase ? phase : null;
  const [pickId, setPickId] = useState<PlayerId | null>(null);
  const [sent, setSent] = useState(false);

  const pick = (id: PlayerId) => {
    if (!assassin?.candidateIds.includes(id) || sent) {
      return;
    }

    if (id !== pickId) {
      play("assassin-aim");
    }

    setPickId(id);
  };

  const confirm = () => {
    if (!pickId) {
      return;
    }

    setSent(true);
    void client.act({ type: "assassinate", targetId: pickId }).then((ok) => {
      if (!ok) {
        setSent(false);
      }
    });
  };

  const lady = useLadyPick(view, phase.name === "lady" ? phase : null, client);
  const remaining = useTurnClock(phase.name === "lady" ? view.turn : null);
  const reduced = useReducedMotion();
  const seconds = remaining === null ? null : remaining / 1000;
  const stage = seconds === null ? null : timerStage(seconds);
  const ladyActing = lady.holder !== null && !lady.sent;
  const turnKey = view.turn ? String(view.turn.endsAt) : null;
  const [said, setSaid] = useState<{ key: string; line: string } | null>(null);

  useTurnTitle(
    countdownTitle(
      turnTitle(view, ending?.struck ?? true),
      ladyActing && !card ? seconds : null,
    ),
  );

  if (
    phase.name === "lady" &&
    turnKey !== null &&
    stage !== null &&
    stage !== "running" &&
    said?.key !== turnKey
  ) {
    setSaid({ key: turnKey, line: announceLine("lady", ladyActing) });
  }

  const total = (view.settings.turnTimer ?? 0) * 1000;
  const timerProps =
    phase.name === "lady" && remaining !== null && seconds !== null && total > 0
      ? {
          remaining,
          total,
          label: timerLabel(view, "lady", ladyActing, seconds),
          stepped: reduced,
        }
      : null;
  const timer = timerProps ? <TurnTimer {...timerProps} /> : null;
  const over = phase.name === "game_over" ? phase : null;
  const solid = !ending || ending.solid;
  const struck = !ending || ending.struck;
  const verdict = !ending || ending.verdict;
  const turned = !ending || ending.turned;

  const cards = cardsKey(card?.kind === "quest" ? card.cards : null);
  const cardsShown = card?.kind === "quest" ? card.shown : 0;
  const cardsSettled = card?.kind === "quest" && card.settled;
  const markId = card
    ? null
    : lady.holder
      ? lady.pickId
      : assassin
        ? pickId
        : (over?.assassinTargetId ?? null);
  const markSolid = !assassin && !lady.holder && solid;
  const markTone = lady.holder ? "lady" : "fail";
  const waiting = !card && phase.name === "assassination";
  const skipped = reveal?.skipped ?? false;
  let cardQuests:
    | Pick<GameView, "score" | "questIndex" | "quests" | "rejections">
    | undefined;

  if (card?.kind === "quest") {
    const { after, before } = card;

    cardQuests = {
      score: card.scored ? after.score : before.score,
      quests: card.settled ? after.quests : before.quests,
      questIndex: card.settled ? after.questIndex : before.questIndex,
      rejections: after.rejections,
    };
  } else if (card) {
    cardQuests = {
      ...card.after,
      rejections: !(card.record.approved ? card.tallied : card.pipped)
        ? card.before.rejections
        : card.after.rejections,
    };
  }

  const held = cardQuests ?? view;
  const track = trackKey(
    held.quests,
    held.rejections,
    (over !== null && !card) || questsDecided(held.quests),
  );
  const gather = gatherAt(card?.kind === "quest" ? card : null);
  const landed = card?.kind === "quest" && card.landed;
  const shot =
    card?.kind === "quest"
      ? questShot(card.settled)
      : cards
        ? "cards"
        : "table";
  const endingPhase = over && !card ? (ending?.phase ?? null) : null;
  const elapsed = ending?.elapsed ?? null;
  const scene = useMemo<TablePlay>(
    () => ({
      shot,
      leaderId: null,
      teamIds: [],
      cards: cardsFromKey(cards),
      cardsShown,
      cardsSettled,
      skipped,
      mark: markId ? { id: markId, solid: markSolid, tone: markTone } : null,
      waiting,
      ending: endingPhase && elapsed ? { phase: endingPhase, elapsed } : null,
      track: trackFromKey(track),
      gather,
      landed,
    }),
    [
      shot,
      endingPhase,
      elapsed,
      cards,
      cardsShown,
      cardsSettled,
      skipped,
      markId,
      markSolid,
      markTone,
      waiting,
      track,
      gather,
      landed,
    ],
  );

  const ladyBlocked = new Map(
    lady.holder && !card
      ? ladyRows(view, lady.holder).map((row) => [row.id, row.reason])
      : [],
  );

  const marks: Record<string, SeatMark> = Object.fromEntries(
    view.players.map((p): [string, SeatMark] => [
      p.id,
      {
        status:
          !card && assassin && p.id === pickId
            ? "named"
            : !card && lady.holder && p.id === lady.pickId
              ? "chosen"
              : p.connected
                ? undefined
                : "away",
        chosen: !card && lady.holder !== null && p.id === lady.pickId,
        blocked: ladyBlocked.get(p.id) ?? undefined,
        role: !card && over && turned ? over.roles[p.id] : undefined,
        lady:
          !over && p.id === view.ladyHolderId
            ? phase.name === "lady"
              ? "glow"
              : "still"
            : undefined,
      },
    ]),
  );

  const quest = `Quest ${view.questIndex + 1}`;
  const caption = over
    ? endingCaption(view, over, {
        struck,
        merlin: !ending || ending.merlin,
      })
    : "";
  let announce: string | undefined =
    said !== null && said.key === turnKey ? said.line : undefined;
  let shown: Shown;

  if (card) {
    const title = card.kind === "vote" ? "The vote" : "The quest";
    const actions = <RevealActions layer={card} />;

    shown = {
      eyebrow: quest,
      title,
      line: "",
      panel:
        card.kind === "vote" ? (
          <VoteRevealCard view={view} reveal={card} />
        ) : (
          <QuestRevealCard view={view} reveal={card} />
        ),
      actions,
      peek: {
        title,
        state: card.moving
          ? "It turns over"
          : card.auto
            ? "It closes by itself"
            : "Continue when you are ready",
        action: <RevealAction layer={card} />,
      },
    };
  } else if (phase.name === "assassination") {
    const words = assassinationWords(assassin !== null);
    const label = nameButton(view, pickId);

    shown = {
      eyebrow: words.eyebrow,
      title: words.title,
      line: words.lead,
      panel: (
        <>
          <h2 className="font-display text-xl leading-tight font-medium">
            {words.title}
          </h2>
          <p className="mt-0.5 text-base leading-snug">{words.rule}</p>
          <p className="text-ink-muted mt-1 text-base leading-snug">
            {words.note}
          </p>
          {assassin ? (
            <CandidateList
              view={view}
              candidateIds={assassin.candidateIds}
              pickId={pickId}
              disabled={sent}
              onPick={pick}
            />
          ) : null}
        </>
      ),
      actions: assassin ? (
        sent ? (
          <LockedNote>Your guess is in.</LockedNote>
        ) : (
          <HoldConfirmButton
            key={pickId ?? "none"}
            label={label}
            icon={<IconTarget size={18} />}
            disabled={!pickId}
            onConfirm={confirm}
          />
        )
      ) : (
        <StatusLine>Waiting for the Assassin.</StatusLine>
      ),
      peek: assassin
        ? {
            title: words.title,
            state: sent ? "Your guess is in." : label,
          }
        : { title: words.title, state: "Waiting for the Assassin." },
    };
  } else if (phase.name === "lady") {
    const words = ladyTurnWords(view, phase);
    const label = examineLabel(view, lady.pickId);
    const holder = lady.holder;
    const waitLine = waitingLine(view, [phase.holderId]);

    shown = {
      eyebrow: words.eyebrow,
      title: words.title,
      line: turnLine(view),
      panel: (
        <>
          <h2 className="font-display text-xl leading-tight font-medium">
            {words.title}
          </h2>
          <p className="mt-0.5 text-base leading-snug">{words.body}</p>
          {holder ? (
            <LadyPickList
              view={view}
              phase={holder}
              pickId={lady.pickId}
              disabled={lady.sent}
              onPick={lady.pick}
            />
          ) : null}
        </>
      ),
      actions: holder ? (
        <>
          {lady.sent ? (
            <button
              type="button"
              className="sl-btn sl-btn--primary w-full"
              disabled
            >
              The Lady is looking…
            </button>
          ) : lady.pickId ? (
            <HoldConfirmButton
              key={lady.pickId}
              label={label}
              icon={<IconEye size={18} />}
              tone="lady"
              disabled={false}
              onConfirm={lady.confirm}
            />
          ) : (
            <button
              type="button"
              className="sl-btn sl-btn--primary w-full"
              disabled
            >
              {label}
            </button>
          )}
          {lady.problem ? (
            <p role="alert" className="text-fail text-center text-base">
              {ladyProblemLine(lady.problem)}
            </p>
          ) : null}
          {stage === "zero" && ladyActing ? (
            <p
              className="text-ink-muted text-center text-base"
              data-times-up=""
            >
              {TIMES_UP_HINT}
            </p>
          ) : null}
        </>
      ) : (
        <StatusLine>{waitLine}</StatusLine>
      ),
      peek: holder
        ? {
            title: words.title,
            state: lady.sent ? "The Lady is looking…" : label,
          }
        : { title: words.title, state: waitLine },
    };
  } else {
    const host = view.you.isHost;
    const moving = ending?.moving ?? false;
    const title = verdict ? verdictTitle(phase.winner) : "The game is over";
    const skipButton = ending?.moving ? (
      <button
        type="button"
        className="sl-btn sl-btn--ghost w-full"
        onClick={ending.skip}
      >
        Skip
      </button>
    ) : null;
    const waitLine = onward ? hostResetLine(view) : hostWaitLine(view);
    const actions = onward ? (
      moving ? null : (
        <>
          <StatusLine live={false}>{waitLine}</StatusLine>
          <PrimaryButton onClick={onward}>Back to lobby</PrimaryButton>
        </>
      )
    ) : host ? (
      moving ? null : (
        <div className="flex flex-col gap-1.5">
          <PrimaryButton onClick={client.reset}>Back to lobby</PrimaryButton>
          <p className="text-ink-muted text-center text-sm leading-snug">
            Same seats. Everyone readies up again.
          </p>
          <LeaveButton onClick={client.leave} />
        </div>
      )
    ) : (
      <>
        <StatusLine live={false}>{waitLine}</StatusLine>
        <LeaveButton onClick={client.leave} />
      </>
    );

    if (ending?.played) {
      announce = struck ? verdictTitle(phase.winner) : caption;
    }

    shown = {
      eyebrow: "The end of the game",
      title,
      line: verdict ? "Every role is shown. Talk it over together." : caption,
      panel: (
        <>
          {finalLead ? <FinalLeadNotice view={view} lead={finalLead} /> : null}
          <GameOverPanel
            view={view}
            phase={phase}
            verdict={verdict}
            turned={turned}
            moving={moving}
            land={ending?.played === true && !moving}
          />
        </>
      ),
      actions: (
        <>
          {error ? (
            <p role="alert" className="text-fail text-center text-base">
              {error.message}
            </p>
          ) : null}
          {skipButton}
          {actions}
        </>
      ),
      peek: {
        title,
        state: moving
          ? caption || title
          : host
            ? "Back to lobby when you are ready"
            : waitLine,
        action: moving ? undefined : onward ? (
          <PrimaryButton onClick={onward}>Back to lobby</PrimaryButton>
        ) : host ? (
          <PrimaryButton onClick={client.reset}>Back to lobby</PrimaryButton>
        ) : undefined,
      },
    };
  }

  const motion = reveal?.moving ?? false;

  return (
    <TableShell
      step={card ? `${phase.name}:reveal` : phase.name}
      heading={{
        eyebrow: shown.eyebrow,
        title: shown.title,
        line: <span data-turn-line="">{shown.line}</span>,
      }}
      view={view}
      shown={shownView(view, reveal)}
      players={players}
      play={scene}
      marks={marks}
      pickable={
        (assassin !== null && !sent && !card) ||
        (lady.holder !== null && !lady.sent && !card)
      }
      onPick={
        card ? undefined : assassin ? pick : lady.holder ? lady.pick : undefined
      }
      listed={assassin !== null}
      quests={cardQuests}
      proposals={
        card?.kind === "vote" && !card.turned
          ? card.before.proposals
          : undefined
      }
      spun={card?.kind === "vote" && !card.record.approved && card.pipped}
      settled={card?.kind === "quest" && card.settled ? card.index : undefined}
      bumped={
        card?.kind === "quest" && card.scored
          ? card.quest.status === "fail"
            ? "evil"
            : "good"
          : undefined
      }
      rootProps={
        reveal && (reveal.kind !== "ending" || reveal.played)
          ? {
              onPointerDown: motion ? reveal.skip : undefined,
              "data-skip": !motion,
            }
          : undefined
      }
      timer={timer}
      announce={announce}
      peek={{ ...shown.peek, timer }}
      panel={shown.panel}
      actions={shown.actions}
    />
  );
}
