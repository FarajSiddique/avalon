import { ROOM_CODE_PATTERN } from "@/shared/constants";

const ROOM_PATH = /^\/room\/([^/]+)\/?$/;

export function isAppNextInFlow(from: string, to: string): boolean {
  const code = ROOM_PATH.exec(to)?.[1];

  return from === "/" && code !== undefined && ROOM_CODE_PATTERN.test(code);
}
