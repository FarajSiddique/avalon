import { z } from "zod";
import {
  BODIES,
  CLOAKS,
  EMBLEMS,
  HEADWEAR,
  SKINS,
  type Avatar,
} from "./avatar";
import {
  NAME_MAX_LENGTH,
  NAME_PATTERN,
  ROOM_CODE_PATTERN,
  SCREEN_ID_PATTERN,
  TURN_TIMER_SECONDS,
  normalizeName,
  normalizeRoomCode,
} from "./constants";
import type {
  AvatarInput,
  CreateRoomInput,
  GameAction,
  JoinRoomInput,
  KickInput,
  ResumeInput,
  RoomRequests,
  ScreenAdmitInput,
  SettingsInput,
  WatchInput,
} from "./protocol";
import { OPTIONAL_ROLES } from "./roles";

export const nameSchema = z
  .string()
  .transform(normalizeName)
  .pipe(z.string().min(1).max(NAME_MAX_LENGTH).regex(NAME_PATTERN));

export const roomCodeSchema = z
  .string()
  .transform(normalizeRoomCode)
  .pipe(z.string().regex(ROOM_CODE_PATTERN));

const playerIdSchema = z.string().min(1).max(64);

export const avatarSchema = z.object({
  body: z.enum(BODIES),
  skin: z.enum(SKINS),
  cloak: z.enum(CLOAKS),
  headwear: z.enum(HEADWEAR),
  emblem: z.enum(EMBLEMS),
}) satisfies z.ZodType<Avatar>;

// oxlint-disable-next-line unicorn/prefer-top-level-await -- zod's .catch, not a promise
const optionalAvatarSchema = avatarSchema.optional().catch(undefined);

export const createRoomSchema = z.object({
  name: nameSchema,
  avatar: optionalAvatarSchema,
}) satisfies z.ZodType<CreateRoomInput>;

export const joinRoomSchema = z.object({
  name: nameSchema,
  avatar: optionalAvatarSchema,
}) satisfies z.ZodType<JoinRoomInput>;

export const avatarInputSchema = z.object({
  avatar: avatarSchema,
}) satisfies z.ZodType<AvatarInput>;

export const resumeSchema = z.object({
  token: z.string().min(1).max(200),
}) satisfies z.ZodType<ResumeInput>;

export const watchSchema = z.object({
  token: z.string().min(1).max(200).optional(),
}) satisfies z.ZodType<WatchInput>;

export const screenAdmitSchema = z.object({
  screenId: z.string().regex(SCREEN_ID_PATTERN),
  allow: z.boolean(),
}) satisfies z.ZodType<ScreenAdmitInput>;

export const readySchema = z.object({
  ready: z.boolean(),
}) satisfies z.ZodType<RoomRequests["lobby:ready"]["input"]>;

export const kickSchema = z.object({
  playerId: playerIdSchema,
}) satisfies z.ZodType<KickInput>;

export const emptySchema = z.null();

export const settingsSchema = z.object({
  optionalRoles: z
    .array(z.enum(OPTIONAL_ROLES))
    .max(OPTIONAL_ROLES.length)
    .refine((roles) => new Set(roles).size === roles.length),
  ladyOfTheLake: z.boolean(),
  turnTimer: z.literal(TURN_TIMER_SECONDS).nullable().optional(),
}) satisfies z.ZodType<SettingsInput>;

export const gameActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("confirm_role") }),
  z.object({
    type: z.literal("draft_team"),
    playerIds: z.array(playerIdSchema).max(5),
  }),
  z.object({
    type: z.literal("propose_team"),
    playerIds: z.array(playerIdSchema).min(2).max(5),
  }),
  z.object({ type: z.literal("vote"), vote: z.enum(["approve", "reject"]) }),
  z.object({
    type: z.literal("play_card"),
    card: z.enum(["success", "fail"]),
  }),
  z.object({ type: z.literal("lady_examine"), targetId: playerIdSchema }),
  z.object({ type: z.literal("assassinate"), targetId: playerIdSchema }),
]) satisfies z.ZodType<GameAction>;

export const clientMessageSchema = z.object({
  id: z.number().int().nonnegative(),
  event: z.string().min(1).max(40),
  payload: z.unknown(),
});
