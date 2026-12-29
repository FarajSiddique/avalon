import {
  useCallback,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";
import type { GameView, ProposalRecord } from "@/shared/views";
import { IconChevronDown } from "@/components/ui/icons";
import { Disclosure } from "@/components/lobby/disclosure";
import { RolePeek } from "@/components/role/role-peek";
import { EndGameButton } from "@/components/room/end-game-button";
import { TableHereSwitch } from "@/components/controller/table-here-switch";
import { useTableHere } from "@/client/table-here";
import {
  usePickAt,
  useStage,
  useStagePlay,
  useStageSlot,
} from "@/components/stage/stage-context";
import { StageTags, type SeatMark } from "@/components/stage/stage-tags";
import { knownEvilIds } from "./known-evil";
import type { TablePlay, TablePlayer } from "@/components/three/types";
import { QuestTrack } from "./quest-track";
import { cssVars } from "@/client/css-vars";
import { useWide } from "@/client/use-wide";
import { Scoreboard } from "./scoreboard";
import { LadyFindings } from "./lady-findings";
import { LadyRecord } from "./lady-record";
import { findingsSummary, recordSummary } from "./lady-words";
import { historySummary, questsSummary } from "./summaries";
import { useSheet, type SheetHandle } from "./use-sheet";
import { VoteHistory } from "./vote-history";
import { CutText } from "./cut-text";
import "./table-stage.css";

const TAP_SLOP_PX = 8;

type Inset = "head" | "pinned" | "peek";

type MeasureRef = (node: HTMLElement | null) => (() => void) | undefined;

interface OverlayInsets {
  head: MeasureRef;
  pinned: MeasureRef;
  peek: MeasureRef;
  peekBar: RefObject<HTMLElement | null>;
  style: CSSProperties;
}

function useOverlayInsets(): OverlayInsets {
  const peekBar = useRef<HTMLElement | null>(null);
  const [sizes, setSizes] = useState<Record<Inset, number>>({
    head: 128,
    pinned: 200,
    peek: 120,
  });

  const measure = useCallback((inset: Inset, el: HTMLElement) => {
    const read = () => {
      const height = Math.round(el.getBoundingClientRect().height);

      setSizes((s) => (s[inset] === height ? s : { ...s, [inset]: height }));
    };

    read();
    const observer = new ResizeObserver(read);

    observer.observe(el);

    return () => observer.disconnect();
  }, []);

  const head = useCallback<MeasureRef>(
    (node) => (node ? measure("head", node) : undefined),
    [measure],
  );
  const pinned = useCallback<MeasureRef>(
    (node) => (node ? measure("pinned", node) : undefined),
    [measure],
  );
  const peek = useCallback<MeasureRef>(
    (node) => {
      if (!node) {
        return undefined;
      }

      peekBar.current = node;
      const stop = measure("peek", node);

      return () => {
        stop();
        peekBar.current = null;
      };
    },
    [measure],
  );

  return {
    head,
    pinned,
    peek,
    peekBar,
    style: cssVars({
      "--head-h": `${sizes.head}px`,
      "--pinned-h": `${sizes.pinned}px`,
      "--peek-h": `${sizes.peek}px`,
    }),
  };
}

function GrabBar() {
  return (
    <span
      aria-hidden="true"
      className="bg-line-strong pointer-events-none block h-1 w-10 rounded-full"
    />
  );
}

export interface SheetPeek {
  title: string;
  state: string;
  action?: ReactNode;
  timer?: ReactNode;
}

function SheetPeekBar({
  view,
  peek,
  sheetId,
  collapsed,
  handle,
  onToggle,
  barRef,
  buttonRef,
}: {
  view: GameView;
  peek: SheetPeek;
  sheetId: string;
  collapsed: boolean;
  handle: SheetHandle;
  onToggle: () => void;
  barRef: Ref<HTMLDivElement>;
  buttonRef: RefObject<HTMLButtonElement | null>;
}) {
  return (
    <div
      ref={barRef}
      data-sheet-peek=""
      className="sl-sheet-peek absolute inset-x-0 bottom-0 z-30 lg:hidden"
      aria-hidden={!collapsed}
      inert={!collapsed}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={false}
        aria-controls={sheetId}
        aria-label={`Show the round: ${peek.title}, ${peek.state}`}
        className="sl-sheet-handle flex min-h-[4rem] w-full flex-col items-stretch px-4 pt-1.5 pb-1 text-left"
        onClick={onToggle}
        {...handle}
      >
        <span className="flex justify-center">
          <GrabBar />
        </span>
        <span className="mt-2.5 flex min-h-8 items-center gap-3">
          <span className="min-w-0 flex-1 truncate text-base leading-snug">
            <span className="font-display text-lg font-medium">
              <CutText view={view} text={peek.title} />
            </span>
            <span className="text-ink-muted">
              {" "}
              · <CutText view={view} text={peek.state} />
            </span>
          </span>
          <span className="text-ink-muted flex flex-none items-center gap-1 text-sm font-bold">
            Show
            <IconChevronDown size={18} className="rotate-180" />
          </span>
        </span>
      </button>
      {peek.timer ? <div className="px-4 pt-1">{peek.timer}</div> : null}
      {peek.action ? (
        <div className="flex flex-col gap-2.5 px-4 pt-2 pb-[calc(0.875rem+env(safe-area-inset-bottom))]">
          {peek.action}
        </div>
      ) : (
        <div className="pb-[calc(0.5rem+env(safe-area-inset-bottom))]" />
      )}
    </div>
  );
}

type Section = "quests" | "history" | "lady" | "findings";

export interface ShellHeading {
  eyebrow: string;
  title: string;
  line: ReactNode;
}

export function TableShell({
  step,
  heading,
  view,
  players,
  play,
  marks,
  pickable = false,
  onPick,
  listed = false,
  quests,
  proposals,
  bumped,
  spun,
  settled,
  panel,
  actions,
  peek,
  rootProps,
  timer,
  announce,
  fold,
  onEndGame,
}: {
  step: string;
  heading: ShellHeading;
  view: GameView;
  players: ReadonlyArray<TablePlayer>;
  play: TablePlay;
  marks: Readonly<Record<string, SeatMark>>;
  pickable?: boolean;
  onPick?: (id: string) => void;
  listed?: boolean;
  quests?: Pick<GameView, "score" | "questIndex" | "quests" | "rejections">;
  proposals?: ReadonlyArray<ProposalRecord>;
  bumped?: "good" | "evil";
  spun?: boolean;
  settled?: number;
  panel: ReactNode;
  actions: ReactNode;
  peek: SheetPeek;
  rootProps?: {
    style?: CSSProperties;
    onPointerDown?: () => void;
    "data-skip"?: boolean;
  };
  timer?: ReactNode;
  announce?: string;
  fold?: { id: string; folded: boolean };
  onEndGame?: () => void;
}) {
  const stage = useStage();
  const here = useTableHere();
  const focus = useRef<HTMLDivElement>(null);

  useStageSlot({ mode: "table", reveal: "whole", fade: 0 }, focus);
  useStagePlay(play);
  const [arrive] = useState(() => stage.phase !== "table");
  const {
    head,
    pinned,
    peek: measurePeek,
    peekBar,
    style: insetStyle,
  } = useOverlayInsets();

  const wide = useWide();

  const main = useRef<HTMLElement>(null);
  const sheet = useRef<HTMLElement>(null);
  const sheetId = useId();
  const {
    collapsed,
    dragging,
    toggle: toggleSheet,
    handle,
    scopeStyle,
  } = useSheet({ enabled: !wide, scope: main, sheet, peek: peekBar });
  const hideButton = useRef<HTMLButtonElement>(null);
  const showButton = useRef<HTMLButtonElement>(null);

  const pressHandle = () => {
    const wasCollapsed = collapsed;

    if (flushSync(toggleSheet)) {
      (wasCollapsed ? hideButton : showButton).current?.focus();
    }
  };

  const [glide, setGlide] = useState(false);
  const mainRef = useCallback((node: HTMLElement | null) => {
    if (!node) {
      return undefined;
    }

    main.current = node;
    const frame = requestAnimationFrame(() => setGlide(true));

    return () => {
      cancelAnimationFrame(frame);
      main.current = null;
    };
  }, []);
  const [chosen, setChosen] = useState<Partial<Record<Section, boolean>>>({});
  const open: Record<Section, boolean> = {
    quests: chosen.quests ?? wide,
    history: chosen.history ?? false,
    lady: chosen.lady ?? false,
    findings: chosen.findings ?? false,
  };
  const toggle = (section: Section) => () =>
    setChosen((o) => ({ ...o, [section]: !open[section] }));

  const pickAt = usePickAt();
  const press = useRef<{ x: number; y: number; id: number } | null>(null);

  const onFocusDown = (e: ReactPointerEvent) => {
    press.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };

  const onFocusUp = (e: ReactPointerEvent) => {
    const down = press.current;

    press.current = null;

    if (!pickable || !onPick || !down || down.id !== e.pointerId) {
      return;
    }

    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);

    if (moved > TAP_SLOP_PX) {
      return;
    }

    const id = pickAt(e.clientX, e.clientY);

    if (id) {
      onPick(id);
    }
  };

  const inClass = arrive ? "sl-overlay-in" : "";
  const body = (
    <>
      <div
        className="min-h-0 overflow-y-auto px-4 pt-3 lg:px-5 lg:pt-4"
        data-step-panel=""
      >
        {panel}
      </div>
      <div className="flex flex-none flex-col gap-2.5 px-4 pt-3 pb-[calc(0.875rem+env(safe-area-inset-bottom))] lg:px-5 lg:pb-5">
        {actions}
      </div>
    </>
  );

  return (
    <main
      ref={mainRef}
      className="relative z-10 flex h-dvh flex-col overflow-hidden"
      data-step={step}
      data-sheet={collapsed ? "collapsed" : "open"}
      data-sheet-drag={dragging ? "" : undefined}
      data-skip={rootProps?.["data-skip"] ? "true" : undefined}
      style={{
        ...insetStyle,
        ...scopeStyle,
        ...cssVars({
          "--slot-bottom": collapsed
            ? "var(--peek-h)"
            : "calc(var(--pinned-h) + 7.25rem + 0.75rem)",
        }),
        ...rootProps?.style,
      }}
      onPointerDown={rootProps?.onPointerDown}
    >
      <div
        ref={focus}
        data-stage-slot="table"
        data-pickable={pickable}
        data-glide={glide ? "" : undefined}
        className="sl-table-focus absolute inset-x-0 top-[var(--head-h)] bottom-[var(--slot-bottom)] z-0 lg:top-[calc(var(--head-h)+2.75rem)] lg:right-[28rem] lg:bottom-0"
        onPointerDown={onFocusDown}
        onPointerUp={onFocusUp}
        onPointerCancel={() => {
          press.current = null;
        }}
      />

      <div className="pointer-events-none absolute inset-0 z-10">
        <StageTags
          players={players}
          marks={marks}
          evilIds={
            view.phase.name === "game_over" ? undefined : knownEvilIds(view.you)
          }
          pickable={pickable}
          onPick={onPick}
          listed={listed}
        />
      </div>

      <header
        ref={head}
        className={`${inClass} relative z-20 px-4 pt-3 pb-2 lg:absolute lg:top-8 lg:left-8 lg:max-w-[30rem] lg:p-0`}
        style={cssVars({ "--arrive-at": "0ms" })}
      >
        <div className="sl-over-scene min-w-0">
          <p className="sl-eyebrow pr-28 lg:pr-0">{heading.eyebrow}</p>
          <h1 className="font-display mt-0.5 pr-28 text-[1.625rem] leading-tight font-medium wrap-anywhere lg:pr-0 lg:text-5xl">
            <CutText view={view} text={heading.title} />
          </h1>
        </div>
        <div className="mt-1 flex flex-col items-start gap-2 lg:mt-2 lg:gap-4">
          <p className="sl-over-scene text-ink line-clamp-2 min-w-0 pr-28 text-base leading-snug wrap-anywhere lg:line-clamp-none lg:pr-0 lg:text-lg lg:leading-relaxed">
            {heading.line}
          </p>
          <div className="flex-none">
            <RolePeek view={view} />
          </div>
        </div>
      </header>

      <section
        ref={sheet}
        id={sheetId}
        aria-label="The round"
        aria-hidden={collapsed || undefined}
        inert={collapsed}
        className={`sl-panel sl-sheet ${inClass} absolute inset-x-0 bottom-0 z-20 flex max-h-[72%] flex-col rounded-b-none border-b-0 lg:inset-x-auto lg:top-6 lg:right-6 lg:bottom-6 lg:max-h-none lg:w-[26rem] lg:rounded-b-[var(--corner-lg)] lg:border-b`}
        style={cssVars({ "--arrive-at": "140ms" })}
      >
        <div
          className="sl-sheet-grip sl-sheet__fade relative flex h-4 flex-none justify-center pt-1.5 lg:hidden"
          {...handle}
        >
          <GrabBar />
          <button
            ref={hideButton}
            type="button"
            aria-expanded={true}
            aria-controls={sheetId}
            aria-label="Hide the round, show the table"
            className="sl-sheet-handle absolute -top-4 left-1/2 h-11 w-28 -translate-x-1/2"
            onClick={pressHandle}
          />
        </div>
        <div
          className={`sl-sheet__fade sl-scroll-edge min-h-0 flex-1 overflow-y-auto px-4 lg:scroll-pb-16 lg:px-5 lg:pt-3 ${onEndGame ? "lg:min-h-32" : ""}`}
        >
          <Disclosure
            name="quests"
            title="Quests"
            summary={questsSummary(quests ?? view)}
            open={open.quests}
            onToggle={toggle("quests")}
          >
            <div className="flex flex-col gap-4">
              <Scoreboard view={quests ?? view} bumped={bumped} spun={spun} />
              <div className="border-line border-t border-dashed" />
              <QuestTrack
                view={quests ? { ...view, quests: [...quests.quests] } : view}
                settled={settled}
              />
            </div>
          </Disclosure>
          <Disclosure
            name="history"
            title="Vote history"
            summary={historySummary(proposals ?? view.proposals)}
            open={open.history}
            onToggle={toggle("history")}
          >
            <VoteHistory
              view={proposals ? { ...view, proposals: [...proposals] } : view}
            />
          </Disclosure>
          {view.settings.ladyOfTheLake ? (
            <Disclosure
              name="lady"
              title="The Lady’s record"
              summary={recordSummary(view)}
              open={open.lady}
              onToggle={toggle("lady")}
            >
              <LadyRecord view={view} />
            </Disclosure>
          ) : null}
          {view.you.ladyResults.length > 0 &&
          view.phase.name !== "game_over" ? (
            <Disclosure
              name="findings"
              title="Your findings"
              summary={findingsSummary(view)}
              open={open.findings}
              onToggle={toggle("findings")}
            >
              <LadyFindings view={view} />
            </Disclosure>
          ) : null}
          {view.bigScreen || here ? (
            <div className="border-line border-t py-3">
              <TableHereSwitch />
            </div>
          ) : null}
          {onEndGame ? (
            <EndGameButton
              onPress={onEndGame}
              className="lg:bg-surface py-3 lg:sticky lg:bottom-0 lg:z-10 lg:-mx-5 lg:py-1.5"
            />
          ) : null}
        </div>

        <div
          ref={pinned}
          className="sl-sheet__fade border-line flex min-h-0 flex-col border-t"
        >
          {timer ? (
            <div
              className={`flex-none px-4 pt-3 lg:px-5 lg:pt-4 ${fold?.folded ? "pb-[calc(0.75rem+env(safe-area-inset-bottom))]" : ""}`}
            >
              {timer}
            </div>
          ) : null}
          {fold ? (
            <div
              id={fold.id}
              className="sl-panel-fold__body"
              data-folded={fold.folded ? "" : undefined}
              inert={fold.folded}
            >
              <div className="sl-panel-fold__inner">{body}</div>
            </div>
          ) : (
            body
          )}
        </div>
      </section>

      <SheetPeekBar
        view={view}
        peek={peek}
        sheetId={sheetId}
        collapsed={collapsed}
        handle={handle}
        onToggle={pressHandle}
        barRef={measurePeek}
        buttonRef={showButton}
      />
      <p className="sr-only" aria-live="polite" data-timer-announce="">
        {announce}
      </p>
    </main>
  );
}
