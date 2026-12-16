import type { MoonState, TrackMoon, TrackPlay } from "@/components/three/types";
import type { QuestView } from "@/shared/views";

const STATES: ReadonlyArray<MoonState> = [
  "upcoming",
  "current",
  "success",
  "fail",
  "unplayed",
];

function isMoonState(value: string): value is MoonState {
  return STATES.some((state) => state === value);
}

export function trackKey(
  quests: ReadonlyArray<QuestView>,
  rejections: number,
  over: boolean,
): string {
  const moons = quests.map((quest) => {
    const state =
      over && (quest.status === "upcoming" || quest.status === "current")
        ? "unplayed"
        : quest.status;

    return `${state}.${quest.teamSize}.${quest.failsRequired}`;
  });

  return `${moons.join(",")}|${rejections}`;
}

export function trackFromKey(key: string): TrackPlay | null {
  const [list = "", count = "0"] = key.split("|");

  if (!list) {
    return null;
  }

  const moons = list.split(",").map((part): TrackMoon => {
    const [state = "upcoming", size = "0", fails = "1"] = part.split(".");

    return {
      state: isMoonState(state) ? state : "upcoming",
      teamSize: Number(size),
      twoFails: fails === "2",
    };
  });

  return { moons, rejections: Number(count) };
}

export function questShot(settled: boolean): "cards" | "table" {
  return settled ? "table" : "cards";
}

export function gatherAt(
  reveal: { settled: boolean; index: number } | null,
): number | null {
  return reveal?.settled ? reveal.index : null;
}

export function questsDecided(quests: ReadonlyArray<QuestView>): boolean {
  const count = (status: QuestView["status"]) =>
    quests.filter((quest) => quest.status === status).length;

  return count("success") >= 3 || count("fail") >= 3;
}
