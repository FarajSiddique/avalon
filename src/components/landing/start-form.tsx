import { useNavigate } from "@tanstack/react-router";
import { useCallback, useId, useRef, useState } from "react";
import { focusField, nameProblem } from "@/client/form-field";
import { markNewSeat, saveToken } from "@/client/session";
import { loadSavedAvatar } from "@/client/use-avatar";
import { useHydrated } from "@/client/use-hydrated";
import { useWebGLGate } from "@/client/use-webgl-gate";
import {
  sceneDown,
  useStageStatus,
  useStageStore,
} from "@/components/stage/stage-context";
import type { FlightPath } from "@/components/three/types";
import { NoWebGLNotice } from "@/components/ui/no-webgl-notice";
import { IconArrowRight, IconScreen, IconStar } from "@/components/ui/icons";
import { createRoom } from "@/functions/rooms";
import {
  ROOM_CODE_LENGTH,
  ROOM_CODE_PATTERN,
  normalizeName,
  normalizeRoomCode,
} from "@/shared/constants";

const LEAVE_MS = 420;

function field(form: HTMLFormElement, name: string): string {
  const value = new FormData(form).get(name);

  return typeof value === "string" ? value : "";
}

export function StartForm() {
  const navigate = useNavigate();
  const hydrated = useHydrated();
  const nameId = useId();
  const codeId = useId();
  const hintId = useId();
  const createErrorId = useId();
  const joinErrorId = useId();
  const screenCodeId = useId();
  const screenHintId = useId();
  const screenErrorId = useId();
  const [screenError, setScreenError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [nameInvalid, setNameInvalid] = useState(false);
  const gate = useWebGLGate();
  const stageFailed = useStageStatus() === "failed";
  const stage = useStageStore();
  const timer = useRef(0);
  const owner = useCallback(() => () => window.clearTimeout(timer.current), []);

  function fly(path: FlightPath, code: string) {
    const { depart, status } = stage.getState();
    const still =
      sceneDown(status) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (status !== "failed") {
      depart(path);
    }

    window.scrollTo({ top: 0, behavior: still ? "auto" : "smooth" });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => {
        void navigate({ to: "/room/$code", params: { code } });
      },
      still ? 0 : LEAVE_MS,
    );
  }

  async function onCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = normalizeName(field(form, "table-name"));

    if (busy) {
      return;
    }

    const problem = nameProblem(name);

    if (problem) {
      setNameInvalid(true);
      setCreateError(problem);
      focusField(form, "table-name");

      return;
    }

    setBusy(true);
    setCreateError(null);

    try {
      const avatar = loadSavedAvatar();
      const result = await createRoom({
        data: avatar ? { name, avatar } : { name },
      });

      if (result.ok) {
        saveToken(result.data.code, result.data.token);
        markNewSeat(result.data.code);
        fly("create", result.data.code);

        return;
      }

      setCreateError(result.error.message);
    } catch {
      setCreateError("Could not reach the server. Try again.");
    }

    setBusy(false);
  }

  function onJoin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const code = normalizeRoomCode(field(form, "code"));

    if (!ROOM_CODE_PATTERN.test(code)) {
      setJoinError(`A room code is ${ROOM_CODE_LENGTH} letters.`);
      focusField(form, "code");

      return;
    }

    setJoinError(null);
    fly("join", code);
  }

  function onShow(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const code = normalizeRoomCode(field(form, "screen-code"));

    if (!ROOM_CODE_PATTERN.test(code)) {
      setScreenError(`A room code is ${ROOM_CODE_LENGTH} letters.`);
      focusField(form, "screen-code");

      return;
    }

    setScreenError(null);
    void navigate({ to: "/room/$code/watch", params: { code } });
  }

  if (gate === "none" || stageFailed) {
    return <NoWebGLNotice bare />;
  }

  return (
    <div ref={owner} className="flex flex-col gap-4">
      <form
        noValidate
        onSubmit={(event) => void onCreate(event)}
        className="flex flex-col gap-4"
      >
        <div>
          <label htmlFor={nameId} className="sl-label">
            Your name
          </label>
          <input
            id={nameId}
            name="table-name"
            type="text"
            className="sl-input"
            placeholder="What the table calls you"
            autoComplete="off"
            autoCapitalize="words"
            spellCheck={false}
            enterKeyHint="go"
            required
            aria-invalid={nameInvalid}
            aria-describedby={createErrorId}
            onInput={() => {
              setNameInvalid(false);
              setCreateError(null);
            }}
          />
        </div>
        <button
          type="submit"
          className="sl-btn sl-btn--primary w-full"
          disabled={!hydrated || busy}
        >
          <IconStar size={18} />
          {busy ? "Creating…" : "Create a room"}
        </button>
        <p
          id={createErrorId}
          role="alert"
          className="text-fail -mt-2 text-sm empty:-mt-4"
        >
          {createError}
        </p>
      </form>

      <div className="flex items-center gap-3" aria-hidden="true">
        <span className="border-line h-px flex-1 border-t border-dashed" />
        <span className="text-ink-muted text-base font-semibold">
          or join friends
        </span>
        <span className="border-line h-px flex-1 border-t border-dashed" />
      </div>

      <form noValidate onSubmit={onJoin}>
        <label htmlFor={codeId} className="sl-label">
          Have a room code?
        </label>
        <div className="flex gap-2.5">
          <input
            id={codeId}
            name="code"
            type="text"
            className="sl-input sl-input--code min-w-0 flex-1"
            placeholder="KNGT"
            maxLength={ROOM_CODE_LENGTH + 2}
            inputMode="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="go"
            aria-describedby={`${hintId} ${joinErrorId}`}
            aria-invalid={joinError !== null}
            required
            onInput={() => {
              if (joinError) {
                setJoinError(null);
              }
            }}
          />
          <button
            type="submit"
            className="sl-btn sl-btn--ghost flex-none"
            disabled={!hydrated}
          >
            Join
            <IconArrowRight size={18} />
          </button>
        </div>
        <p id={hintId} className="text-ink-muted mt-2 text-base leading-snug">
          Four letters, shown on the host&apos;s screen.
        </p>
        <p
          id={joinErrorId}
          role="alert"
          className="text-fail mt-2 text-sm empty:mt-0"
        >
          {joinError}
        </p>
      </form>

      <div className="flex items-center gap-3" aria-hidden="true">
        <span className="border-line h-px flex-1 border-t border-dashed" />
        <span className="text-ink-muted text-base font-semibold">
          or play on a TV
        </span>
        <span className="border-line h-px flex-1 border-t border-dashed" />
      </div>

      <form noValidate onSubmit={onShow}>
        <label htmlFor={screenCodeId} className="sl-label">
          Show a room on a big screen
        </label>
        <div className="flex gap-2.5">
          <input
            id={screenCodeId}
            name="screen-code"
            type="text"
            className="sl-input sl-input--code min-w-0 flex-1"
            placeholder="KNGT"
            maxLength={ROOM_CODE_LENGTH + 2}
            inputMode="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="go"
            aria-describedby={`${screenHintId} ${screenErrorId}`}
            aria-invalid={screenError !== null}
            required
            onInput={() => {
              if (screenError) {
                setScreenError(null);
              }
            }}
          />
          <button
            type="submit"
            className="sl-btn sl-btn--ghost flex-none"
            disabled={!hydrated}
          >
            <IconScreen size={18} />
            Show
          </button>
        </div>
        <p
          id={screenHintId}
          className="text-ink-muted mt-2 text-base leading-snug"
        >
          On a laptop or TV, enter the code from a phone that made the room.
        </p>
        <p
          id={screenErrorId}
          role="alert"
          className="text-fail mt-2 text-sm empty:mt-0"
        >
          {screenError}
        </p>
      </form>
    </div>
  );
}
