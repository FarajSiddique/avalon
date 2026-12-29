import { useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { cssVars } from "@/client/css-vars";
import { lookSummary } from "@/client/avatar";
import type { RoomClient } from "@/client/room-client";
import { saveAvatar } from "@/client/use-avatar";
import { useWide } from "@/client/use-wide";
import {
  useStage,
  useStagePlayers,
  useStageSlot,
  useStageStore,
} from "@/components/stage/stage-context";
import type { TablePlayer } from "@/components/three/types";
import { IconArrowRight } from "@/components/ui/icons";
import { guideRoom } from "@/components/guide/guide-room";
import { GuideSheet } from "@/components/guide/guide-sheet";
import { ConnectionStatus } from "@/components/room/connection-status";
import { OPTIONAL_ROLES, type OptionalRole } from "@/shared/roles";
import { avatarKey, type Avatar } from "@/shared/avatar";
import type { ProtocolError } from "@/shared/protocol";
import type { LobbyView } from "@/shared/views";
import { BigScreenHint } from "./big-screen-hint";
import { Disclosure } from "./disclosure";
import { GuideRow } from "./guide-row";
import { HostSettings } from "./host-settings";
import { LobbyActions } from "./lobby-actions";
import { LookPicker } from "./look-picker";
import { PlayerList } from "./player-list";
import { RoomCode } from "./room-code";
import { playersSummary, settingsSummary } from "./summaries";

const AFTER_FLIGHT_MS = 1700;

type Section = "players" | "settings";

export function LobbyScreen({
  view,
  client,
  error,
  online,
}: {
  view: LobbyView;
  client: RoomClient;
  error: ProtocolError | null;
  online: boolean;
}) {
  const isHost = view.you.isHost;
  const hostName = view.players.find((p) => p.isHost)?.name ?? "The host";
  const canStart = view.startBlockers.length === 0;

  const you = view.players.find((p) => p.id === view.you.id);
  const saved = you?.avatar ?? null;

  const [draft, setDraft] = useState<Avatar | null>(null);
  const [saving, setSaving] = useState<Avatar | null>(null);
  const picking = draft !== null;
  const closing = useRef(false);
  const latestSave = useRef(0);
  const opener = useRef<HTMLButtonElement>(null);

  const openPicker = () => {
    const current = saving ?? saved;

    if (current) {
      closing.current = false;
      setDraft(current);
    }
  };

  const closePicker = () => {
    if (closing.current || !draft) {
      return;
    }

    closing.current = true;
    flushSync(() => setDraft(null));
    opener.current?.focus({ preventScroll: true });

    const submitted = saving ?? saved;

    if (submitted && avatarKey(draft) === avatarKey(submitted)) {
      return;
    }

    const request = ++latestSave.current;

    setSaving(draft);
    void client.setAvatar(draft).then((ok) => {
      if (ok) {
        saveAvatar(draft);
      }

      if (request === latestSave.current) {
        setSaving(null);
      }
    });
  };

  const store = useStageStore();
  const stage = useStage();
  const focus = useRef<HTMLDivElement>(null);
  const [arriveAt] = useState(() =>
    store.getState().pending ? AFTER_FLIGHT_MS : 0,
  );

  useStageSlot(
    picking
      ? { mode: "lobby", reveal: "whole", fade: 0, shot: "portrait" }
      : { mode: "lobby", reveal: "whole", fade: 0 },
    focus,
  );
  const landed = stage.phase === "lobby";
  const yourLook = draft ?? saving;
  const shownLook = yourLook ?? saved;

  const players = useMemo<Array<TablePlayer>>(
    () =>
      view.players
        .filter((p) => landed || p.id !== view.you.id)
        .map((p) => ({
          id: p.id,
          name: p.name,
          avatar: p.id === view.you.id && yourLook ? yourLook : p.avatar,
          isHost: p.isHost,
          isYou: p.id === view.you.id,
          connected: p.connected,
          ready: p.isHost || p.ready,
        })),
    [view.players, view.you.id, landed, yourLook],
  );

  useStagePlayers(players);

  const [reading, setReading] = useState(false);
  const wide = useWide();
  const [chosen, setChosen] = useState<Partial<Record<Section, boolean>>>({});
  const open: Record<Section, boolean> = {
    players: chosen.players ?? wide,
    settings: chosen.settings ?? false,
  };
  const toggle = (section: Section) => () =>
    setChosen((o) => {
      const isOpen = o[section] ?? (section === "players" ? wide : false);

      return { ...o, [section]: !isOpen };
    });

  const lead = isHost
    ? "Share the link. The game can start once everyone here is ready."
    : `You are at ${hostName}'s table. Get ready, and ${hostName} starts the game.`;
  const short = isHost
    ? "Send friends the link to join you."
    : `Get ready, and ${hostName} starts the game.`;
  const arrive = (extra: number) =>
    cssVars({ "--arrive-at": `${arriveAt + extra}ms` });

  const toggleRole = (role: OptionalRole) => {
    const on = view.settings.optionalRoles.includes(role);

    client.setSettings({
      ...view.settings,
      optionalRoles: OPTIONAL_ROLES.filter((r) =>
        r === role ? !on : view.settings.optionalRoles.includes(r),
      ),
    });
  };

  return (
    <main className="relative z-10 flex h-dvh flex-col overflow-hidden">
      <header
        className="sl-overlay-in px-4 pt-4 pr-32 lg:absolute lg:top-8 lg:left-8 lg:flex lg:flex-col lg:items-start lg:gap-5 lg:p-0"
        style={arrive(0)}
      >
        <div className="sl-over-scene min-w-0 lg:max-w-[30rem]">
          <p className="sl-eyebrow">The lobby</p>
          <h1 className="font-display mt-0.5 text-[1.75rem] leading-tight font-medium lg:text-5xl">
            Gather at the fire
          </h1>
          <p className="text-ink mt-1.5 hidden text-lg leading-relaxed lg:block">
            {lead}
          </p>
        </div>
        {wide ? <RoomCode code={view.code} /> : null}
        {wide && !view.bigScreen ? (
          <BigScreenHint className="sl-over-scene lg:max-w-[26rem]" />
        ) : null}
        <ConnectionStatus
          online={online}
          className="mt-2 lg:mt-0 lg:self-start"
        />
      </header>

      <div
        ref={focus}
        data-stage-slot="lobby"
        className={
          picking
            ? "pointer-events-none absolute top-[4.5rem] right-[var(--look-slot-right)] bottom-[var(--look-slot-bottom)] left-0 lg:top-28 lg:right-[calc(var(--look-sheet-w)+1.5rem)] lg:bottom-0"
            : "pointer-events-none absolute inset-x-0 top-[4.5rem] bottom-[24rem] lg:top-28 lg:right-[28rem] lg:bottom-0"
        }
      />

      <section
        aria-label="Room"
        inert={picking}
        className={`sl-panel sl-overlay-in absolute inset-x-0 bottom-0 flex max-h-[78%] flex-col rounded-b-none border-b-0 lg:inset-x-auto lg:top-20 lg:right-6 lg:bottom-6 lg:max-h-none lg:w-[26rem] lg:rounded-b-[var(--corner-lg)] lg:border-b ${picking ? "pointer-events-none opacity-0" : ""}`}
        style={arrive(140)}
      >
        {wide ? null : (
          <div className="flex items-center gap-3 px-4 pt-3">
            <RoomCode code={view.code} />
            <p className="text-ink-muted min-w-0 text-base leading-snug">
              {short}
            </p>
          </div>
        )}
        {wide || view.bigScreen ? null : (
          <BigScreenHint className="px-4 pt-2" />
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-1 lg:px-5 lg:pt-3">
          <Disclosure
            name="players"
            title="Around the fire"
            summary={playersSummary(view)}
            open={open.players}
            onToggle={toggle("players")}
          >
            <PlayerList
              view={view}
              allReady={canStart}
              onKick={isHost ? client.kick : undefined}
            />
          </Disclosure>
          <div className="sl-disclosure" data-section="look">
            <h2>
              <button
                ref={opener}
                type="button"
                aria-haspopup="dialog"
                aria-expanded={picking}
                onClick={openPicker}
                className="sl-disclosure__summary"
              >
                <span className="flex min-w-0 flex-1 items-baseline gap-3">
                  <span className="font-display flex-none text-xl leading-tight font-medium">
                    Your look
                  </span>
                  <span className="text-ink-muted min-w-0 flex-1 truncate text-right text-base leading-snug">
                    {shownLook ? lookSummary(shownLook) : null}
                  </span>
                </span>
                <IconArrowRight size={20} className="flex-none" />
              </button>
            </h2>
          </div>
          <GuideRow onOpen={() => setReading(true)} />
          <Disclosure
            name="settings"
            title={isHost ? "Host settings" : "Game settings"}
            summary={settingsSummary(view)}
            open={open.settings}
            onToggle={toggle("settings")}
          >
            <HostSettings
              view={view}
              onToggleRole={toggleRole}
              onToggleLady={() =>
                client.setSettings({
                  ...view.settings,
                  ladyOfTheLake: !view.settings.ladyOfTheLake,
                })
              }
              onTimer={(turnTimer) =>
                client.setSettings({ ...view.settings, turnTimer })
              }
              readOnly={!isHost}
            />
          </Disclosure>
        </div>

        <LobbyActions
          view={view}
          error={error}
          onReady={client.setReady}
          onStart={client.start}
          onLeave={client.leave}
        />
      </section>

      {draft ? (
        <LookPicker value={draft} onChange={setDraft} onClose={closePicker} />
      ) : null}
      {reading ? (
        <GuideSheet room={guideRoom(view)} onClose={() => setReading(false)} />
      ) : null}
    </main>
  );
}
