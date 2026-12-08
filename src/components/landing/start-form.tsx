import { useNavigate } from "@tanstack/react-router";
import { useCallback, useId, useRef, useState } from "react";
import { focusField, NAME_MISSING } from "@/client/form-field";
import { saveToken } from "@/client/session";
import { loadSavedAvatar } from "@/client/use-avatar";
import { useHydrated } from "@/client/use-hydrated";
import { useWebGLGate } from "@/client/use-webgl-gate";
import {
  useStageStatus,
  useStageStore,
} from "@/components/stage/stage-context";
import type { FlightPath } from "@/components/three/types";
import { NoWebGLNotice } from "@/components/ui/no-webgl-notice";
import { IconArrowRight, IconStar } from "@/components/ui/icons";
import { createRoom } from "@/functions/rooms";
import {
  NAME_MAX_LENGTH,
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
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [nameMissing, setNameMissing] = useState(false);
  const gate = useWebGLGate();
  const stageFailed = useStageStatus() === "failed";
  const stage = useStageStore();
  const timer = useRef(0);
  const owner = useCallback(() => () => window.clearTimeout(timer.current), []);

  function fly(path: FlightPath, code: string) {
    const { depart, status } = stage.getState();
    const still =
      status === "failed" ||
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

    if (!name) {
      setNameMissing(true);
      setCreateError(NAME_MISSING);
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
            maxLength={NAME_MAX_LENGTH}
            autoComplete="off"
            autoCapitalize="words"
            spellCheck={false}
            enterKeyHint="go"
            required
            aria-invalid={nameMissing}
            aria-describedby={createErrorId}
            onInput={() => {
              if (nameMissing) {
                setNameMissing(false);
                setCreateError(null);
              }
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
    </div>
  );
}
