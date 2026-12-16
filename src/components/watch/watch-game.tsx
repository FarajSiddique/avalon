import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { cssVars } from "@/client/css-vars";
import { useChangeCue } from "@/client/use-change-cue";
import { useCountCues } from "@/client/use-count-cues";
import { useReducedMotion } from "@/client/use-reduced-motion";
import { useTurnClock } from "@/client/use-turn-clock";
import type { WatchTableView } from "@/shared/views";
import { useStagePlay, useStageSlot } from "@/components/stage/stage-context";
import { StageTags } from "@/components/stage/stage-tags";
import type { TablePlay, TablePlayer } from "@/components/three/types";
import { verdictTitle } from "@/components/table/end-words";
import { cardsFromKey, cardsKey } from "@/components/table/quest-cards";
import {
  gatherAt,
  questsDecided,
  questShot,
  trackFromKey,
  trackKey,
} from "@/components/table/track-play";
import { TurnTimer } from "@/components/table/turn-timer";
import { QUEST_TIMEOUT_LINE } from "@/components/table/timer-words";
import { useWatchReveal } from "./use-watch-reveal";
import { WatchEnding } from "./watch-ending";
import {
  endingLine,
  ladyNotice,
  ladyNoticeLine,
  ladyPassLine,
  leadNotice,
  leadNoticeWords,
  stepWords,
  voteTimeoutLine,
  watchTimerLabel,
} from "./watch-game-words";
import { WatchQuestReveal } from "./watch-quest-reveal";
import { WatchStep } from "./watch-step";
import { heldTrack, shownTeam, watchMarks } from "./watch-table";
import { WatchTimeout } from "./watch-timeout";
import { WatchTrack } from "./watch-track";
import { WatchVoteReveal } from "./watch-vote-reveal";
import "./watch-game.css";

const ENDED = (): number => Infinity;

export function WatchGame({
  view,
  link,
  players,
  chrome,
}: {
  view: WatchTableView;
  link: number;
  players: ReadonlyArray<TablePlayer>;
  chrome: ReactNode;
}) {
  const { game } = view;
  const { phase } = game;
  const focus = useRef<HTMLDivElement>(null);
  const [headHeight, setHeadHeight] = useState(240);
  const head = useCallback((node: HTMLElement | null) => {
    if (!node) {
      return undefined;
    }

    const read = () => setHeadHeight(node.offsetTop + node.offsetHeight);

    read();
    const observer = new ResizeObserver(read);

    observer.observe(node);

    return () => observer.disconnect();
  }, []);
  const reveal = useWatchReveal(view.code, game, link);
  const reduced = useReducedMotion();
  const card =
    reveal?.kind === "vote" || reveal?.kind === "quest" ? reveal : null;
  const ending = reveal?.kind === "ending" ? reveal : null;
  const over = phase.name === "game_over" ? phase : null;
  const lady = card ? null : ladyNotice(game);
  const leadTimeout = card ? null : leadNotice(game);
  const round = `${game.questIndex}:${game.proposals.length}`;

  useStageSlot({ mode: "table", reveal: "whole", fade: 0 }, focus);

  const track = heldTrack(game, reveal);
  const shown = shownTeam(game, reveal);
  const teamKey = shown.teamIds.join(",");
  const cards = cardsKey(card?.kind === "quest" ? card.cards : null);
  const cardsShown = card?.kind === "quest" ? card.shown : 0;
  const cardsSettled = card?.kind === "quest" && card.settled;
  const trackPlay = trackKey(
    track.quests,
    track.rejections,
    (over !== null && !card) || questsDecided(track.quests),
  );
  const gather = gatherAt(card?.kind === "quest" ? card : null);
  const landed = card?.kind === "quest" && card.landed;
  const shot = card?.kind === "quest" ? questShot(card.settled) : "table";
  const endingPhase = over && !card ? over : null;
  const elapsed = endingPhase ? (ending?.elapsed ?? ENDED) : null;
  const markId = card ? null : (over?.assassinTargetId ?? null);
  const markSolid = !ending || ending.solid;
  const waiting = !card && phase.name === "assassination";
  const scene = useMemo<TablePlay>(
    () => ({
      shot,
      leaderId: endingPhase ? null : shown.leaderId,
      teamIds: teamKey ? teamKey.split(",") : [],
      cards: cardsFromKey(cards),
      cardsShown,
      cardsSettled,
      skipped: false,
      mark: markId ? { id: markId, solid: markSolid, tone: "fail" } : null,
      waiting,
      ending: endingPhase && elapsed ? { phase: endingPhase, elapsed } : null,
      track: trackFromKey(trackPlay),
      gather,
      landed,
    }),
    [
      shot,
      endingPhase,
      shown.leaderId,
      teamKey,
      cards,
      cardsShown,
      cardsSettled,
      markId,
      markSolid,
      waiting,
      elapsed,
      trackPlay,
      gather,
      landed,
    ],
  );

  useStagePlay(scene);

  const marks = watchMarks(game, view.players, reveal, lady !== null);
  const away = view.players.filter((p) => !p.connected).length;
  const leader = phase.name === "team_building" && !card ? game.leaderId : "";

  useChangeCue(String(game.ladyLog.length), link, "lady-pass");
  useChangeCue(leader, link, leader ? "crown" : null);
  useChangeCue(
    card ? "" : `${phase.name}:${round}`,
    link,
    !card && phase.name === "team_vote" ? "propose" : null,
  );
  useCountCues(
    phase.name === "role_reveal" ? phase.confirmedIds.length : 0,
    link,
    "vote-in",
  );
  useCountCues(
    phase.name === "team_vote" ? phase.votedIds.length : 0,
    link,
    "vote-in",
  );
  useCountCues(phase.name === "quest" ? phase.playedCount : 0, link, "card-in");
  useCountCues(
    phase.name === "team_building" ? phase.draftIds.length : 0,
    link,
    "pick",
    "unpick",
  );
  useCountCues(away, link, "away", "back");

  const remaining = useTurnClock(card ? null : game.turn);
  const total = (view.settings.turnTimer ?? 0) * 1000;
  const timed =
    phase.name === "team_building" ||
    phase.name === "team_vote" ||
    phase.name === "quest"
      ? phase.name
      : null;
  const timer =
    remaining !== null && total > 0 && timed ? (
      <TurnTimer
        remaining={remaining}
        total={total}
        label={watchTimerLabel(view, timed, game.leaderId, remaining / 1000)}
        stepped={reduced}
      />
    ) : null;

  const words = stepWords(view);
  let eyebrow = words.eyebrow;
  let title = words.title;
  let leadLine = words.lead;
  let panel: ReactNode = <WatchStep lines={words.lines} />;

  if (card?.kind === "vote") {
    eyebrow = `Quest ${card.record.questIndex + 1} · The vote`;
    title = "The votes turn over.";
    leadLine = "";
    panel = <WatchVoteReveal seated={view} reveal={card} />;
  } else if (card?.kind === "quest") {
    eyebrow = `Quest ${card.index + 1} · The quest`;
    title = "The cards turn over.";
    leadLine = "";
    panel = <WatchQuestReveal seated={view} reveal={card} />;
  } else if (over) {
    const verdict = !ending || ending.verdict;
    const caption = endingLine(view, over, {
      struck: !ending || ending.struck,
      merlin: !ending || ending.merlin,
    });

    title = verdict ? verdictTitle(over.winner) : "The game is over";
    leadLine = verdict
      ? "Every role is shown. Talk it over together."
      : caption;
    panel = (
      <WatchEnding
        view={view}
        phase={over}
        verdict={verdict}
        turned={!ending || ending.turned}
        moving={ending?.moving ?? false}
      />
    );
  }

  const leadWords = leadTimeout
    ? leadNoticeWords(view, leadTimeout, game.rejections)
    : null;
  const notices = (
    <>
      {leadWords ? (
        <WatchTimeout
          kind="lead"
          line={leadWords.line}
          detail={leadWords.detail}
        />
      ) : null}
      {card?.kind === "vote" && card.turned && card.timedOut.length > 0 ? (
        <WatchTimeout kind="vote" line={voteTimeoutLine(view, card.timedOut)} />
      ) : null}
      {card?.kind === "quest" && card.timedOut ? (
        <WatchTimeout kind="quest" line={QUEST_TIMEOUT_LINE} />
      ) : null}
    </>
  );
  const moving = reveal?.moving ?? false;
  const noticed =
    leadWords !== null ||
    (card?.kind === "vote" && card.turned && card.timedOut.length > 0) ||
    (card?.kind === "quest" && card.timedOut);

  return (
    <main
      className="relative z-10 h-dvh overflow-hidden"
      data-watch-root=""
      data-step={phase.name}
      data-big-screen-reveal={reveal?.kind}
      data-skip={reveal && !moving ? "true" : undefined}
      style={cssVars({ "--watch-head-h": `${headHeight}px` })}
    >
      <div
        ref={focus}
        aria-hidden="true"
        data-stage-slot="table"
        className="sl-watch-table pointer-events-none absolute top-[calc(var(--watch-head-h)+1.5rem)] bottom-[clamp(1.5rem,4vh,3rem)] left-0"
      />

      <div className="sl-watch-tags pointer-events-none absolute inset-0 z-10">
        <StageTags players={players} marks={marks} />
      </div>

      <header
        ref={head}
        className="sl-watch-top sl-overlay-in absolute top-8 left-10 z-20 flex max-w-[calc(100vw-var(--watch-panel-w)-6rem)] flex-col gap-3"
      >
        <p className="sl-watch-eyebrow sl-over-scene">
          Room <span data-testid="room-code">{view.code}</span> · {eyebrow}
        </p>
        <h1 className="sl-watch-head sl-over-scene" data-testid="watch-title">
          {title}
        </h1>
        {leadLine ? (
          <p className="sl-watch-lead sl-over-scene" data-watch-lead="">
            {leadLine}
          </p>
        ) : null}
        {timer || noticed ? (
          <div className="flex max-w-[44rem] flex-col gap-3" data-watch-top="">
            {timer}
            {notices}
          </div>
        ) : null}
      </header>

      <aside
        aria-label="The round"
        className="sl-panel sl-watch-panel sl-overlay-in absolute top-16 right-6 bottom-24 z-20 flex flex-col justify-between gap-6 overflow-y-auto p-8"
      >
        <div className="flex flex-col gap-5" data-watch-panel="">
          {lady ? (
            <div
              className="border-line flex flex-col gap-1 border-b pb-5"
              data-lady-line=""
            >
              <p className="sl-watch-line font-bold">
                {ladyNoticeLine(view, lady)}
              </p>
              <p className="sl-watch-line text-ink-muted">
                {ladyPassLine(view, lady)}
              </p>
            </div>
          ) : null}
          {panel}
        </div>
        <WatchTrack
          track={track}
          settled={
            card?.kind === "quest" && card.settled ? card.index : undefined
          }
        />
      </aside>

      {chrome}
    </main>
  );
}
