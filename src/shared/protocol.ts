import type { Avatar } from "./avatar";
import type { TurnTimer } from "./constants";
import type { OptionalRole } from "./roles";
import type {
  PlayerId,
  QuestCard,
  RoomCode,
  ScreenId,
  ServerView,
  Vote,
} from "./views";

export type ErrorCode =
  | "INVALID_PAYLOAD"
  | "ROOM_NOT_FOUND"
  | "ROOM_FULL"
  | "ROOM_IN_PROGRESS"
  | "NAME_TAKEN"
  | "SESSION_INVALID"
  | "NOT_IN_ROOM"
  | "NOT_HOST"
  | "NOT_ALLOWED"
  | "GAME_NOT_STARTABLE"
  | "RATE_LIMITED"
  | "SCREENS_FULL"
  | "OFFLINE";

export interface ProtocolError {
  code: ErrorCode;
  message: string;
}

export type Result<T> =
  { ok: true; data: T } | { ok: false; error: ProtocolError };

export interface SeatGrant {
  code: RoomCode;
  token: string;
}

export interface CreateRoomInput {
  name: string;
  avatar?: Avatar;
}

export interface JoinRoomInput {
  name: string;
  avatar?: Avatar;
}

export interface AvatarInput {
  avatar: Avatar;
}

export interface ResumeInput {
  token: string;
}

export interface WatchInput {
  token?: string;
}

export interface WatchGrant {
  screenId: ScreenId;
  token: string;
  admitted: boolean;
}

export interface ScreenAdmitInput {
  screenId: ScreenId;
  allow: boolean;
}

export interface KickInput {
  playerId: string;
}

export interface SettingsInput {
  optionalRoles: Array<OptionalRole>;
  ladyOfTheLake: boolean;
  turnTimer?: TurnTimer;
}

export type GameAction =
  | { type: "confirm_role" }
  | { type: "draft_team"; playerIds: Array<PlayerId> }
  | { type: "propose_team"; playerIds: Array<PlayerId> }
  | { type: "vote"; vote: Vote }
  | { type: "play_card"; card: QuestCard }
  | { type: "lady_examine"; targetId: PlayerId }
  | { type: "assassinate"; targetId: PlayerId };

export interface RoomRequests {
  "room:join": { input: JoinRoomInput; output: SeatGrant };
  "room:resume": { input: ResumeInput; output: SeatGrant };
  "room:watch": { input: WatchInput; output: WatchGrant };
  "screen:admit": { input: ScreenAdmitInput; output: null };
  "room:leave": { input: null; output: null };
  "lobby:ready": { input: { ready: boolean }; output: null };
  "lobby:settings": { input: SettingsInput; output: null };
  "lobby:kick": { input: KickInput; output: null };
  "lobby:avatar": { input: AvatarInput; output: null };
  "lobby:start": { input: null; output: null };
  "game:action": { input: GameAction; output: null };
  "room:reset": { input: null; output: null };
  "room:end": { input: null; output: null };
}

export type RoomEvent = keyof RoomRequests;

export type RoomClosedReason =
  "not_found" | "expired" | "kicked" | "left" | "refused" | "replaced";

export interface ClientMessage {
  id: number;
  event: RoomEvent;
  payload: unknown;
}

export type ServerMessage =
  | { type: "ack"; id: number; result: Result<unknown> }
  | { type: "state"; view: ServerView }
  | { type: "closed"; reason: RoomClosedReason };

export const SOCKET_PATH = "/api/socket";

export const PING = "ping";
export const PONG = "pong";

export const MAX_MESSAGE_LENGTH = 4096;

export const CLOSE_ROOM_GONE = 4004;
