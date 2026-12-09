import { describe, expect, test } from "vitest";
import {
  PORT_BASE,
  PORT_SLOTS,
  serverPort,
  worktreePort,
} from "./worktree-port.ts";

const AGENTS = "/Users/x/OpenBot/Agents";

describe("each worktree gets its own server port", () => {
  test("the same folder always gets the same port", () => {
    expect(worktreePort("e2e", `${AGENTS}/a/avalon`)).toBe(
      worktreePort("e2e", `${AGENTS}/a/avalon`),
    );
  });

  test("two agents' clones no longer share port 3100", () => {
    const galahad = worktreePort("e2e", `${AGENTS}/galahad/avalon`);
    const percival = worktreePort("e2e", `${AGENTS}/percival/avalon`);

    expect(galahad).not.toBe(percival);
    expect([galahad, percival]).not.toContain(3100);
  });

  test("the restart check never takes the e2e port", () => {
    const dir = `${AGENTS}/a/avalon`;

    expect(worktreePort("restart", dir)).toBe(worktreePort("e2e", dir) + 1);
  });

  test("ports stay in their range", () => {
    for (const name of ["a", "b", "c", "d", "e", "f", "g", "h"]) {
      const port = worktreePort("restart", `${AGENTS}/${name}/avalon`);

      expect(port).toBeGreaterThanOrEqual(PORT_BASE);
      expect(port).toBeLessThan(PORT_BASE + PORT_SLOTS * 2);
    }
  });

  test("PORT still wins when it is set", () => {
    expect(serverPort("e2e", { PORT: "3128" })).toBe(3128);
    expect(serverPort("e2e", {})).toBe(worktreePort("e2e"));
  });
});
