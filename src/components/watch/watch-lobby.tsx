import { earlyEndLine } from "@/client/early-end";
import { IconCheck, IconDoor, IconRing } from "@/components/ui/icons";
import type { WatchLobbyView } from "@/shared/views";
import { JoinQr } from "./join-qr";
import { JOIN_HOST, joinLink, lobbyLines } from "./watch-words";

export function WatchLobby({ view }: { view: WatchLobbyView }) {
  const ended = earlyEndLine(view);
  const lines = lobbyLines(view);
  const ready = view.startBlockers.length === 0;
  const link = joinLink(window.location.origin, view.code);
  const spoken = view.code.split("").join(" ");

  return (
    <section
      aria-label="Join this room"
      className="sl-panel sl-overlay-in flex w-full flex-col gap-6 p-6 lg:absolute lg:top-6 lg:bottom-6 lg:left-6 lg:w-[var(--watch-side-w)] lg:justify-between lg:overflow-y-auto lg:p-10"
    >
      <div className="flex flex-col gap-3">
        <p className="sl-eyebrow">Join the table</p>
        <h1 className="sl-watch-join">
          Join at <span className="text-accent-strong">{JOIN_HOST}</span>
        </h1>
        <p
          className="sl-watch-code"
          aria-label={`Room code ${spoken}`}
          data-testid="room-code"
        >
          {view.code}
        </p>
      </div>

      <div className="flex items-center gap-6">
        <JoinQr link={link} label={`QR code to join room ${spoken}`} />
        <p className="sl-watch-status text-ink-muted">
          Or scan it with your phone.
        </p>
      </div>

      <ul aria-label="Seats at the table" className="sr-only">
        {view.players.map((player) => (
          <li key={player.id} data-testid="watch-seat">
            {player.name}
            {player.isHost ? ", host" : ""}
            {player.connected ? "" : ", away"}
          </li>
        ))}
      </ul>

      <div role="status" aria-live="polite" aria-label="Before the game starts">
        <ul className="flex flex-col gap-2">
          {ended ? (
            <li
              className="sl-watch-status flex items-start gap-3 font-bold"
              data-testid="watch-line"
            >
              <IconDoor size={28} className="text-accent mt-1" />
              {ended}
            </li>
          ) : null}
          {lines.map((line) => (
            <li
              key={line}
              className="sl-watch-status flex items-start gap-3"
              data-testid="watch-line"
            >
              {ready ? (
                <IconCheck size={28} className="text-success mt-1 flex-none" />
              ) : (
                <IconRing size={28} className="text-warning mt-1 flex-none" />
              )}
              {line}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
