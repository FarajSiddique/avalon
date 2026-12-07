import { Color, Group, Vector3 } from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { Bin } from "../kit";
import type { Palette } from "../palette";
import type { Seating, Standing } from "../seating";
import type { TablePlay } from "../types";
import { TablePlayView } from "./table-play";

/**
 * The scene paints a few textures on a 2D canvas as it is built. Node has
 * no canvas: a stand-in takes the drawing and keeps nothing.
 */
function fakeCanvas() {
  const ctx = new Proxy(
    {},
    {
      get: (_, key) =>
        key === "createImageData"
          ? (w: number, h: number) => ({
              data: new Uint8ClampedArray(w * h * 4),
            })
          : () => undefined,
      set: () => true,
    },
  );

  return { width: 0, height: 0, getContext: () => ctx };
}

beforeAll(() => {
  vi.stubGlobal("document", { createElement: fakeCanvas });
});

/** Every art token as one colour: the test reads positions, not colours. */
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a stand-in palette: every token reads as white
const palette = new Proxy({}, { get: () => new Color(1, 1, 1) }) as Palette;

function seat(id: string, x: number): Standing {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions -- a stand-in seat: the crown reads only where it stands
  return {
    id,
    isYou: id === "a",
    angle: 0,
    at: new Vector3(x, 0, 0),
    arrive: 1,
    figure: { setGlow: () => undefined },
  } as unknown as Standing;
}

function table() {
  const seats = [seat("a", 0), seat("b", 4)];
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions -- a stand-in for the seating, which needs a browser
  const seating = {
    standing: () => seats,
    ringLook: null,
  } as unknown as Seating;

  const parent = new Group();
  const view = new TablePlayView(palette, new Bin(), parent, seating);
  const crown = () => parent.getObjectByName("crown");

  return { view, crown };
}

function play(leaderId: string, skipped = false): TablePlay {
  return {
    shot: "table",
    leaderId,
    teamIds: [],
    cards: null,
    cardsShown: 0,
    skipped,
  };
}

describe("the crown", () => {
  it("flies to a new leader over a few frames", () => {
    const { view, crown } = table();

    view.set(play("a"));
    view.settle();
    view.set(play("b"));
    view.update(1 / 60, 0, null);

    expect(crown()?.position.x).toBeGreaterThan(0);
    expect(crown()?.position.x).toBeLessThan(1);
  });

  it("lands on the new leader at once when the sequence was skipped", () => {
    const { view, crown } = table();

    view.set(play("a"));
    view.settle();
    view.set(play("b", true));
    view.update(1 / 60, 0, null);

    expect(crown()?.position.x).toBe(4);
  });
});
