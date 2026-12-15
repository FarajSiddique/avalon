import type { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import type { Avatar } from "@/shared/avatar";
import { ROLES, type Alignment } from "@/shared/roles";
import type { PhaseView, QuestCard } from "@/shared/views";
import { endingScript } from "@/components/table/timelines";
import type { Palette } from "./palette";

export interface TablePlayer {
  id: string;
  name: string;
  avatar: Avatar;
  isHost: boolean;
  isYou: boolean;
  connected: boolean;
  ready: boolean;
}

export interface Pointer {
  x: number;
  y: number;
}

export type FlightPath = "create" | "join" | "back";

export interface Flight {
  path: FlightPath;
  progress: number;
}

export type TableShot =
  | "role"
  | "table"
  | "team"
  | "cards"
  | "portrait"
  | "named"
  | "merlin"
  | "wide";

export type GameOverPhase = Extract<PhaseView, { name: "game_over" }>;

export interface TableEnding {
  phase: GameOverPhase;
  elapsed: () => number;
}

export interface EndingCast {
  kind: "merlin" | "short";
  winner: Alignment;
  assassinId: string | null;
  namedId: string | null;
  merlinId: string | null;
  evilIds: ReadonlyArray<string>;
  goodIds: ReadonlyArray<string>;
}

export function endingCast(phase: GameOverPhase): EndingCast {
  const seats = Object.entries(phase.roles);
  const idOf = (role: string) => seats.find(([, r]) => r === role)?.[0] ?? null;
  const side = (alignment: Alignment) =>
    seats.filter(([, r]) => ROLES[r].alignment === alignment).map(([id]) => id);
  const namedId = phase.assassinTargetId;

  return {
    kind: namedId === null ? "short" : "merlin",
    winner: phase.winner,
    assassinId: idOf("assassin"),
    namedId,
    merlinId: idOf("merlin"),
    evilIds: side("evil"),
    goodIds: side("good"),
  };
}

export interface TablePlay {
  shot: TableShot;
  leaderId: string | null;
  teamIds: ReadonlyArray<string>;
  cards: ReadonlyArray<QuestCard> | null;
  cardsShown: number;
  cardsSettled?: boolean;
  skipped?: boolean;
  mark?: { id: string; solid: boolean; tone?: "fail" | "lady" } | null;
  waiting?: boolean;
  ending?: TableEnding | null;
  track?: TrackPlay | null;
  gather?: number | null;
  landed?: boolean;
}

export type MoonState =
  "upcoming" | "current" | "success" | "fail" | "unplayed";

export interface TrackMoon {
  teamSize: number;
  twoFails: boolean;
  state: MoonState;
}

export interface TrackPlay {
  moons: ReadonlyArray<TrackMoon>;
  rejections: number;
}

interface Frame {
  time: number;
  dt: number;
  pointer: Pointer;
  blend?: number;
  flight?: Flight | null;
  shot?: ShotMove;
}

export interface ShotMove {
  to: TableShot | null;
  progress: number;
  id: number;
}

export interface Layout {
  width: number;
  height: number;
  aspect: number;
  wide: boolean;
}

interface SceneContext {
  renderer: WebGLRenderer;
  palette: Palette;
  lite: boolean;
  low: boolean;
  displayFont?: string;
}

export interface ConceptScene {
  scene: Scene;
  camera: PerspectiveCamera;
  update(frame: Frame): void;
  resize(layout: Layout): void;
  dispose(): void;
  bloom: { strength: number; radius: number; threshold: number };
  posterTime: number;
  setPlayers?(players: ReadonlyArray<TablePlayer>): void;
  anchors?(): ReadonlyMap<string, Vector3>;
  seated?(): number;
  settle?(): void;
  cut?(): void;
  setPlay?(play: TablePlay | null): void;
  pick?(x: number, y: number): string | null;
}

export type CreateConcept = (ctx: SceneContext) => ConceptScene;

export function endingPlaying(play: TablePlay | null): boolean {
  const ending = play?.ending;

  return ending
    ? ending.elapsed() < endingScript(ending.phase).beats.end
    : false;
}
