import { createHash } from "node:crypto";

export const PORT_BASE = 4000;
export const PORT_SLOTS = 2000;

export type PortUse = "e2e" | "restart";

const OFFSET: Record<PortUse, number> = { e2e: 0, restart: 1 };

export function worktreePort(
  use: PortUse,
  dir: string = process.cwd(),
): number {
  const hash = createHash("sha256").update(dir).digest().readUInt32BE(0);

  return PORT_BASE + (hash % PORT_SLOTS) * 2 + OFFSET[use];
}

export function serverPort(
  use: PortUse,
  env: Readonly<Record<string, string | undefined>> = process.env,
): number {
  return env.PORT ? Number.parseInt(env.PORT, 10) : worktreePort(use);
}
