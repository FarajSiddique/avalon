import type { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import type { Avatar } from "@/shared/avatar";
import type { Alignment } from "@/shared/roles";
import type { QuestCard } from "@/shared/views";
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

export type TableShot = "role" | "table" | "team" | "cards" | "portrait";

export type MarkTone = "fail" | "lady" | "neutral";

export type StrikeLook = "fail" | "fading" | "neutral";

export interface TablePlay {
  shot: TableShot;
  leaderId: string | null;
  teamIds: ReadonlyArray<string>;
  cards: ReadonlyArray<QuestCard> | null;
  cardsShown: number;
  cardsSettled?: boolean;
  skipped?: boolean;
  mark?: { id: string; solid: boolean; tone?: MarkTone } | null;
  waiting?: boolean;
  evil?: { ids: ReadonlyArray<string>; winner: Alignment } | null;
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
  strike?(): StrikeLook | null;
  settle?(): void;
  setPlay?(play: TablePlay | null): void;
  pick?(x: number, y: number): string | null;
}

export type CreateConcept = (ctx: SceneContext) => ConceptScene;
