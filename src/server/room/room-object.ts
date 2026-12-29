import { DurableObject } from "cloudflare:workers";
import type { z } from "zod";
import {
  CLOSE_ROOM_GONE,
  MAX_MESSAGE_LENGTH,
  PING,
  PONG,
  type ProtocolError,
  type Result,
  type RoomClosedReason,
  type SeatGrant,
  type SettingsInput,
  type ServerMessage,
  type WatchGrant,
} from "@/shared/protocol";
import type { Avatar } from "@/shared/avatar";
import type { GameAction } from "@/shared/protocol";
import {
  avatarInputSchema,
  clientMessageSchema,
  emptySchema,
  gameActionSchema,
  joinRoomSchema,
  kickSchema,
  readySchema,
  resumeSchema,
  screenAdmitSchema,
  settingsSchema,
  watchSchema,
} from "@/shared/schemas";
import type { PlayerId, RoomCode, ScreenId, WatchView } from "@/shared/views";
import { rngFromSeed } from "../game/rng";
import { fullBudget, readBudget, spend, type Budget } from "./budget";
import { secureRandomInt } from "./code";
import {
  projectView,
  projectWatchView,
  type LiveScreens,
} from "./project-view";
import {
  RoomError,
  admitScreen,
  applyRoomAction,
  createRoom,
  endRoomGame,
  findSeat,
  hostUpdate,
  joinRoom,
  kickSeat,
  leaveRoom,
  expireRoomTurn,
  nextDue,
  openScreen,
  recordActivity,
  refuseScreen,
  setAvatar,
  setReady,
  setSettings,
  resetRoom,
  startRoomGame,
  upgradeRoom,
  withPresence,
  type RoomDeps,
  type RoomState,
  type ScreenTicket,
  type Seated,
} from "./state";

const ROOM_KEY = "room";

interface SocketAttachment extends Budget {
  playerId: PlayerId | null;
  screen: ScreenTicket | null;
  screenSince: number;
}

const RATE_LIMITED_MESSAGE = "Too fast. Wait a moment and try again.";

const CLOSE_TRY_AGAIN = 1013;

type Audience = "host" | "everyone";

const deps: RoomDeps = {
  now: () => Date.now(),
  newId: () => crypto.randomUUID(),
  newSecret: () => {
    const bytes = crypto.getRandomValues(new Uint8Array(32));

    return btoa(String.fromCharCode(...bytes))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", "");
  },
  randomInt: secureRandomInt,
};

function readScreen(screen: unknown): ScreenTicket | null {
  if (
    typeof screen === "object" &&
    screen !== null &&
    "id" in screen &&
    typeof screen.id === "string" &&
    "tokenHash" in screen &&
    typeof screen.tokenHash === "string" &&
    "admitted" in screen &&
    typeof screen.admitted === "boolean"
  ) {
    return {
      id: screen.id,
      tokenHash: screen.tokenHash,
      admitted: screen.admitted,
    };
  }

  return null;
}

function readAttachment(socket: WebSocket, now: number): SocketAttachment {
  const value: unknown = socket.deserializeAttachment();

  if (typeof value !== "object" || value === null) {
    return { playerId: null, screen: null, screenSince: 0, ...fullBudget(now) };
  }

  const playerId =
    "playerId" in value && typeof value.playerId === "string"
      ? value.playerId
      : null;

  const screen = "screen" in value ? readScreen(value.screen) : null;
  const screenSince =
    "screenSince" in value && typeof value.screenSince === "number"
      ? value.screenSince
      : 0;

  return { playerId, screen, screenSince, ...readBudget(value, now) };
}

function writeAttachment(
  socket: WebSocket,
  attachment: SocketAttachment,
): void {
  socket.serializeAttachment(attachment);
}

function seatOf(socket: WebSocket): PlayerId | null {
  return readAttachment(socket, deps.now()).playerId;
}

function bindSeat(socket: WebSocket, playerId: PlayerId | null): void {
  writeAttachment(socket, { ...readAttachment(socket, deps.now()), playerId });
}

function screenOf(socket: WebSocket): ScreenTicket | null {
  return readAttachment(socket, deps.now()).screen;
}

function bindScreen(socket: WebSocket, screen: ScreenTicket | null): void {
  const now = deps.now();
  const before = readAttachment(socket, now);

  writeAttachment(socket, {
    ...before,
    screen,
    screenSince: before.screen ? before.screenSince : now,
  });
}

function parseEnvelope(
  raw: string | ArrayBuffer,
): { id: number; event: string; payload: unknown } | null {
  if (typeof raw !== "string" || raw.length > MAX_MESSAGE_LENGTH) {
    return null;
  }

  let json: unknown;

  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }

  const message = clientMessageSchema.safeParse(json);

  return message.success ? message.data : null;
}

function send(socket: WebSocket, message: ServerMessage): void {
  try {
    socket.send(JSON.stringify(message));
  } catch {}
}

function fail(code: ProtocolError["code"], message: string): Result<never> {
  return { ok: false, error: { code, message } };
}

export class RoomObject extends DurableObject<Env> {
  private room: RoomState | null | undefined;
  private hostSentAt = 0;
  private hostDueAt: number | null = null;
  private dueTo: Audience = "host";

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair(PING, PONG),
    );
  }

  private async load(): Promise<RoomState | null> {
    if (this.room === undefined) {
      const stored = await this.ctx.storage.get<RoomState>(ROOM_KEY);
      const upgraded = stored ? upgradeRoom(stored, deps.now()) : null;

      this.room = upgraded;

      if (upgraded && upgraded !== stored) {
        await this.save(upgraded);
        await this.scheduleAlarm(upgraded);
      }
    }

    return this.room;
  }

  private async save(state: RoomState): Promise<void> {
    this.room = state;
    await this.ctx.storage.put(ROOM_KEY, state);
  }

  private present(state: RoomState, except?: WebSocket): RoomState {
    return withPresence(
      state,
      this.connectedIds(except),
      deps.now(),
      this.screenAttached(except),
    );
  }

  private async commit(changed: RoomState, except?: WebSocket): Promise<void> {
    const state = this.present(changed, except);

    await this.save(state);
    await this.scheduleAlarm(state, except);
    this.publish(state, except);
  }

  private async refresh(loaded: RoomState, except?: WebSocket): Promise<void> {
    const state = this.present(loaded, except);

    if (state === loaded) {
      this.publish(state, except);
    } else {
      await this.commit(state, except);
    }
  }

  private async commitIntent(state: RoomState): Promise<void> {
    await this.commit(recordActivity(state, deps.now()));
  }

  async create(
    code: RoomCode,
    hostName: string,
    avatar: Avatar | undefined,
  ): Promise<SeatGrant | null> {
    if (await this.load()) {
      return null;
    }

    const seated = createRoom(code, hostName, avatar, deps);

    await this.save(seated.state);
    await this.scheduleAlarm(seated.state);

    return { code, token: seated.token };
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket", { status: 426 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.ctx.acceptWebSocket(server);
    writeAttachment(server, {
      playerId: null,
      screen: null,
      screenSince: 0,
      ...fullBudget(deps.now()),
    });

    if (!(await this.load())) {
      this.closeSocket(server, "not_found");
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(
    socket: WebSocket,
    raw: string | ArrayBuffer,
  ): Promise<void> {
    const now = deps.now();
    const attachment = readAttachment(socket, now);
    const spent = spend(attachment, now);

    writeAttachment(socket, { ...attachment, ...spent.budget });

    const message = parseEnvelope(raw);

    if (!spent.allowed) {
      if (spent.firstRefusal) {
        const code = (await this.load())?.code ?? "(no room)";

        console.warn(
          "[room] message budget exceeded",
          code,
          attachment.playerId ?? "(no seat)",
          message?.event ?? "(unreadable)",
        );
      }

      if (message) {
        send(socket, {
          type: "ack",
          id: message.id,
          result: fail("RATE_LIMITED", RATE_LIMITED_MESSAGE),
        });
      }

      return;
    }

    if (!message) {
      return;
    }

    const result = await this.handle(socket, message.event, message.payload);

    send(socket, { type: "ack", id: message.id, result });
  }

  override async webSocketClose(socket: WebSocket): Promise<void> {
    await this.socketGone(socket);
  }

  override async webSocketError(socket: WebSocket): Promise<void> {
    await this.socketGone(socket);
  }

  override async alarm(): Promise<void> {
    const state = await this.load();

    if (!state) {
      return;
    }

    const now = deps.now();

    if (nextDue(state, now, this.screenAttached()) === "expired") {
      for (const socket of this.ctx.getWebSockets()) {
        this.closeSocket(socket, "expired");
      }

      this.room = null;
      await this.ctx.storage.deleteAll();

      return;
    }

    const next = this.present(
      expireRoomTurn(state, now, rngFromSeed(this.env.AVALON_SEED)),
    );

    if (next === state) {
      this.sendDue(state);
      await this.scheduleAlarm(state);
    } else {
      await this.commit(next);
    }
  }

  private async handle(
    socket: WebSocket,
    event: string,
    payload: unknown,
  ): Promise<Result<unknown>> {
    if (event !== "screen:admit" && screenOf(socket)) {
      return fail("NOT_ALLOWED", "A big screen only shows the table.");
    }

    try {
      switch (event) {
        case "room:watch":
          return await this.run(watchSchema, payload, (input) =>
            this.watch(socket, input.token),
          );
        case "screen:admit":
          return await this.run(screenAdmitSchema, payload, (input) =>
            this.admit(socket, input.screenId, input.allow),
          );
        case "room:join":
          return await this.run(joinRoomSchema, payload, (input) =>
            this.join(socket, input.name, input.avatar),
          );
        case "room:resume":
          return await this.run(resumeSchema, payload, (input) =>
            this.resume(socket, input.token),
          );
        case "lobby:ready":
          return await this.run(readySchema, payload, (input) =>
            this.ready(socket, input.ready),
          );
        case "lobby:kick":
          return await this.run(kickSchema, payload, (input) =>
            this.kick(socket, input.playerId),
          );
        case "room:leave":
          return await this.run(emptySchema, payload, () => this.leave(socket));
        case "lobby:avatar":
          return await this.run(avatarInputSchema, payload, (input) =>
            this.avatar(socket, input.avatar),
          );
        case "lobby:settings":
          return await this.run(settingsSchema, payload, (input) =>
            this.settings(socket, input),
          );
        case "lobby:start":
          return await this.run(emptySchema, payload, () => this.start(socket));
        case "game:action":
          return await this.run(gameActionSchema, payload, (action) =>
            this.act(socket, action),
          );
        case "room:reset":
          return await this.run(emptySchema, payload, () => this.reset(socket));
        case "room:end":
          return await this.run(emptySchema, payload, () =>
            this.endGame(socket),
          );
        default:
          return fail("NOT_ALLOWED", "That is not available yet.");
      }
    } catch (error) {
      if (error instanceof RoomError) {
        return fail(error.code, error.message);
      }

      console.error("[room] request failed", event, error);

      return fail("NOT_ALLOWED", "Something went wrong.");
    }
  }

  private async run<S extends z.ZodType, T>(
    schema: S,
    payload: unknown,
    handler: (input: z.output<S>) => Promise<T>,
  ): Promise<Result<T>> {
    const parsed = schema.safeParse(payload);

    if (!parsed.success) {
      return fail("INVALID_PAYLOAD", "That request was not valid.");
    }

    return { ok: true, data: await handler(parsed.data) };
  }

  private async requireRoom(): Promise<RoomState> {
    const state = await this.load();

    if (!state) {
      throw new RoomError("ROOM_NOT_FOUND", "That room has ended.");
    }

    return state;
  }

  private async join(
    socket: WebSocket,
    name: string,
    avatar: Avatar | undefined,
  ): Promise<SeatGrant> {
    const seated = joinRoom(await this.requireRoom(), name, avatar, deps);

    return this.seat(socket, seated);
  }

  private async resume(socket: WebSocket, token: string): Promise<SeatGrant> {
    const state = await this.requireRoom();
    const player = findSeat(state, token);

    return this.seat(socket, { state, player, token });
  }

  private async ready(socket: WebSocket, ready: boolean): Promise<null> {
    const playerId = this.requireSeated(socket);
    const loaded = await this.requireRoom();
    const state = setReady(loaded, playerId, ready);

    if (state !== loaded) {
      await this.commitIntent(state);
    }

    return null;
  }

  private async avatar(socket: WebSocket, avatar: Avatar): Promise<null> {
    const playerId = this.requireSeated(socket);
    const loaded = await this.requireRoom();
    const state = setAvatar(loaded, playerId, avatar);

    if (state !== loaded) {
      await this.commitIntent(state);
    }

    return null;
  }

  private async settings(
    socket: WebSocket,
    settings: SettingsInput,
  ): Promise<null> {
    const playerId = this.requireSeated(socket);
    const loaded = await this.requireRoom();
    const state = setSettings(loaded, playerId, settings);

    if (state !== loaded) {
      await this.commitIntent(state);
    }

    return null;
  }

  private async start(socket: WebSocket): Promise<null> {
    const playerId = this.requireSeated(socket);
    const state = startRoomGame(
      await this.requireRoom(),
      playerId,
      this.connectedIds(),
      rngFromSeed(this.env.AVALON_SEED),
    );

    await this.commitIntent(state);

    return null;
  }

  private async act(socket: WebSocket, action: GameAction): Promise<null> {
    const playerId = this.requireSeated(socket);
    const state = applyRoomAction(
      await this.requireRoom(),
      playerId,
      action,
      deps.now(),
    );

    await this.commitIntent(state);

    return null;
  }

  private async reset(socket: WebSocket): Promise<null> {
    const playerId = this.requireSeated(socket);

    await this.commitIntent(resetRoom(await this.requireRoom(), playerId));

    return null;
  }

  private async endGame(socket: WebSocket): Promise<null> {
    const playerId = this.requireSeated(socket);

    await this.commitIntent(endRoomGame(await this.requireRoom(), playerId));

    return null;
  }

  private async watch(
    socket: WebSocket,
    token: string | undefined,
  ): Promise<WatchGrant> {
    if (seatOf(socket)) {
      throw new RoomError("NOT_ALLOWED", "A seat cannot be a big screen.");
    }

    const state = await this.requireRoom();
    const opened = openScreen(state, token, this.screenTickets(), deps);

    if (opened.replaced) {
      for (const replaced of this.screenSocketsOf(opened.replaced)) {
        bindScreen(replaced, null);

        try {
          replaced.close(CLOSE_TRY_AGAIN, "replaced");
        } catch {}
      }
    }

    const shownBefore = this.screenAttached();

    if (opened.ticket.admitted) {
      for (const earlier of this.screenSocketsOf(opened.ticket.id)) {
        bindScreen(earlier, null);
        this.closeSocket(earlier, "replaced");
      }
    }

    bindScreen(socket, opened.ticket);

    if (!opened.ticket.admitted) {
      await this.publishSoon(state, "host");
    } else {
      const moved = await this.screenMoved(state, !shownBefore);

      if (!moved.sent) {
        send(socket, {
          type: "state",
          view: projectWatchView(moved.state, this.connectedIds(), deps.now()),
        });
      }
    }

    return {
      screenId: opened.ticket.id,
      token: opened.token,
      admitted: opened.ticket.admitted,
    };
  }

  private async admit(
    socket: WebSocket,
    screenId: ScreenId,
    allow: boolean,
  ): Promise<null> {
    const hostId = this.requireSeated(socket);
    const loaded = await this.requireRoom();
    const open = this.screenTickets();

    if (allow) {
      const state = admitScreen(loaded, hostId, screenId, open, deps.now());

      for (const screenSocket of this.screenSocketsOf(screenId)) {
        const screen = screenOf(screenSocket);

        if (screen) {
          bindScreen(screenSocket, { ...screen, admitted: true });
        }
      }

      await this.commitScreens(loaded, state);

      return null;
    }

    const state = refuseScreen(loaded, hostId, screenId, open);

    for (const screenSocket of this.screenSocketsOf(screenId)) {
      bindScreen(screenSocket, null);
      this.closeSocket(screenSocket, "refused");
    }

    await this.commitScreens(loaded, state);

    return null;
  }

  private async commitScreens(
    loaded: RoomState,
    state: RoomState,
  ): Promise<void> {
    if (state === loaded) {
      await this.refresh(state);
    } else {
      await this.commit(state);
    }
  }

  private async seat(socket: WebSocket, seated: Seated): Promise<SeatGrant> {
    bindSeat(socket, seated.player.id);
    await this.commitIntent(seated.state);

    return { code: seated.state.code, token: seated.token };
  }

  private async kick(socket: WebSocket, targetId: PlayerId): Promise<null> {
    const hostId = this.requireSeated(socket);
    const state = kickSeat(await this.requireRoom(), hostId, targetId);

    await this.removeSeat(state, targetId, "kicked");

    return null;
  }

  private async leave(socket: WebSocket): Promise<null> {
    const playerId = this.requireSeated(socket);
    const state = leaveRoom(
      await this.requireRoom(),
      playerId,
      this.connectedIds(),
    );

    if (state === null) {
      await this.end(playerId);

      return null;
    }

    await this.removeSeat(state, playerId, "left");

    return null;
  }

  private async removeSeat(
    removed: RoomState,
    playerId: PlayerId,
    reason: RoomClosedReason,
  ): Promise<void> {
    for (const socket of this.socketsOf(playerId)) {
      bindSeat(socket, null);
      this.closeSocket(socket, reason);
    }

    await this.commitIntent(removed);
  }

  private async end(lastId: PlayerId): Promise<void> {
    for (const socket of this.ctx.getWebSockets()) {
      const playerId = seatOf(socket);

      bindSeat(socket, null);
      this.closeSocket(socket, playerId === lastId ? "left" : "not_found");
    }

    this.room = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  private requireSeated(socket: WebSocket): PlayerId {
    const playerId = seatOf(socket);

    if (!playerId) {
      throw new RoomError("NOT_IN_ROOM", "Join the room first.");
    }

    return playerId;
  }

  private screenTickets(except?: WebSocket): Array<ScreenTicket> {
    const now = deps.now();

    return this.ctx
      .getWebSockets()
      .flatMap((socket) => {
        const { screen, screenSince } =
          socket === except
            ? { screen: null, screenSince: 0 }
            : readAttachment(socket, now);

        return screen ? [{ screen, screenSince }] : [];
      })
      .toSorted((a, b) => a.screenSince - b.screenSince)
      .map((open) => open.screen);
  }

  private screenSocketsOf(screenId: ScreenId): Array<WebSocket> {
    return this.ctx
      .getWebSockets()
      .filter((socket) => screenOf(socket)?.id === screenId);
  }

  private liveScreens(except?: WebSocket): LiveScreens {
    const tickets = this.screenTickets(except);

    return {
      bigScreen: tickets.some((s) => s.admitted),
      screenRequests: tickets.filter((s) => !s.admitted).map((s) => s.id),
    };
  }

  private screenAttached(except?: WebSocket): boolean {
    return this.liveScreens(except).bigScreen;
  }

  private socketsOf(playerId: PlayerId): Array<WebSocket> {
    return this.ctx
      .getWebSockets()
      .filter((socket) => seatOf(socket) === playerId);
  }

  private connectedIds(except?: WebSocket): Set<PlayerId> {
    const ids = new Set<PlayerId>();

    for (const socket of this.ctx.getWebSockets()) {
      if (socket === except) {
        continue;
      }

      const playerId = seatOf(socket);

      if (playerId) {
        ids.add(playerId);
      }
    }

    return ids;
  }

  private publish(state: RoomState, except?: WebSocket): void {
    const connected = this.connectedIds(except);
    const live = this.liveScreens(except);
    const now = deps.now();
    let watchView: WatchView | null = null;

    this.hostSentAt = now;
    this.hostDueAt = null;
    this.dueTo = "host";

    for (const socket of this.ctx.getWebSockets()) {
      if (socket === except) {
        continue;
      }

      const { playerId, screen } = readAttachment(socket, now);

      if (playerId) {
        send(socket, {
          type: "state",
          view: projectView(state, playerId, connected, now, live),
        });
      } else if (screen?.admitted) {
        watchView ??= projectWatchView(state, connected, now);
        send(socket, { type: "state", view: watchView });
      }
    }
  }

  private async socketGone(socket: WebSocket): Promise<void> {
    try {
      socket.close();
    } catch {}

    const { playerId, screen } = readAttachment(socket, deps.now());

    if (!playerId && !screen) {
      return;
    }

    const loaded = await this.load();

    if (!loaded) {
      return;
    }

    if (!playerId) {
      if (!screen?.admitted) {
        await this.publishSoon(loaded, "host", socket);
      } else {
        await this.screenMoved(loaded, !this.screenAttached(socket), socket);
      }

      return;
    }

    await this.refresh(loaded, socket);
  }

  private async screenMoved(
    loaded: RoomState,
    flipped: boolean,
    except?: WebSocket,
  ): Promise<{ state: RoomState; sent: boolean }> {
    const state = this.present(loaded, except);

    if (state !== loaded) {
      await this.save(state);
      await this.scheduleAlarm(state, except);
    } else if (!flipped) {
      return { state, sent: false };
    }

    return { state, sent: await this.publishSoon(state, "everyone", except) };
  }

  private async publishSoon(
    state: RoomState,
    audience: Audience,
    except?: WebSocket,
  ): Promise<boolean> {
    const update = hostUpdate(this.hostSentAt, this.hostDueAt, deps.now());

    if (audience === "everyone") {
      this.dueTo = "everyone";
    }

    if (update.kind === "send") {
      this.sendDue(state, except);

      return true;
    }

    if (update.kind === "later") {
      this.hostDueAt = update.at;
      await this.scheduleAlarm(state, except);
    }

    return false;
  }

  private sendDue(state: RoomState, except?: WebSocket): void {
    if (this.dueTo === "everyone") {
      this.publish(state, except);
    } else {
      this.sendToHost(state, except);
    }
  }

  private sendToHost(state: RoomState, except?: WebSocket): void {
    const connected = this.connectedIds(except);
    const live = this.liveScreens(except);
    const now = deps.now();

    this.hostSentAt = now;
    this.hostDueAt = null;

    for (const socket of this.socketsOf(state.hostId)) {
      if (socket !== except) {
        send(socket, {
          type: "state",
          view: projectView(state, state.hostId, connected, now, live),
        });
      }
    }
  }

  private closeSocket(socket: WebSocket, reason: RoomClosedReason): void {
    send(socket, { type: "closed", reason });

    try {
      socket.close(CLOSE_ROOM_GONE, reason);
    } catch {}
  }

  private async scheduleAlarm(
    state: RoomState,
    except?: WebSocket,
  ): Promise<void> {
    const now = deps.now();
    const due = nextDue(state, now, this.screenAttached(except));
    const at = due === "expired" ? now : due;

    await this.ctx.storage.setAlarm(
      this.hostDueAt === null ? at : Math.min(at, this.hostDueAt),
    );
  }
}
