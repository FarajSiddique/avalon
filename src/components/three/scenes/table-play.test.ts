import { Color, Group, Vector3 } from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { Bin } from "../kit";
import type { Palette } from "../palette";
import type { Seating, Standing } from "../seating";
import type { TablePlay } from "../types";
import { EVIL_POOL_OPACITY, TablePlayView } from "./table-play";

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
  vi.stubGlobal(
    "Path2D",
    class {
      constructor() {
        return new Proxy(this, { get: () => () => undefined });
      }
    },
  );
});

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

  return { view, crown, parent };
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

function withCards(
  cardsShown: number,
  { skipped = false, cardsSettled = false } = {},
): TablePlay {
  return {
    shot: "cards",
    leaderId: "a",
    teamIds: [],
    cards: ["success", "fail"],
    cardsShown,
    cardsSettled,
    skipped,
  };
}

function flips(parent: Group): Array<number> {
  const out: Array<number> = [];

  parent.traverse((node) => {
    if (node.name === "quest-card") {
      out.push(node.rotation.z);
    }
  });

  return out;
}

function cardsTable() {
  const parent = new Group();
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions -- a stand-in for the seating, which needs a browser
  const seating = {
    standing: () => [seat("a", 0)],
    ringLook: null,
  } as unknown as Seating;
  const cards = new TablePlayView(palette, new Bin(), parent, seating);

  return { cards, parent };
}

function land(view: TablePlayView) {
  for (let i = 0; i < 120; i += 1) {
    view.update(1 / 60, i / 60, null);
  }
}

describe("the quest cards", () => {
  it("turns a card over before the outcome is said", () => {
    const { cards, parent } = cardsTable();

    cards.set(withCards(0));
    land(cards);
    cards.set(withCards(2));

    for (let i = 0; i < 21; i += 1) {
      cards.update(1 / 60, i / 60, null);
    }

    for (const z of flips(parent)) {
      expect(z).toBeCloseTo(0, 5);
    }
  });

  it("finishes a card still turning when the outcome is said", () => {
    const { cards, parent } = cardsTable();

    cards.set(withCards(0));
    land(cards);
    cards.set(withCards(2));

    for (let i = 0; i < 4; i += 1) {
      cards.update(0.05, i * 0.05, null);
    }

    expect(flips(parent).some((z) => Math.abs(z) > 0.1)).toBe(true);
    cards.set(withCards(2, { cardsSettled: true }));
    cards.update(0.05, 0.2, null);

    expect(flips(parent)).toEqual([0, 0]);
  });

  it("lays every card face up at once when the reveal was skipped", () => {
    const { cards, parent } = cardsTable();

    cards.set(withCards(0));
    land(cards);
    cards.set(withCards(2, { skipped: true }));
    cards.update(1 / 60, 0, null);

    expect(flips(parent)).toEqual([0, 0]);
  });
});

function pools(parent: Group): Array<{ x: number; opacity: number }> {
  const out: Array<{ x: number; opacity: number }> = [];

  parent.traverse((node) => {
    const material: unknown = "material" in node ? node.material : null;

    if (node.name === "evil-pool" && node.visible) {
      out.push({
        x: node.position.x,
        opacity:
          typeof material === "object" &&
          material !== null &&
          "opacity" in material &&
          typeof material.opacity === "number"
            ? material.opacity
            : 0,
      });
    }
  });

  return out;
}

function ending(ids: Array<string>, winner: "good" | "evil"): TablePlay {
  return { ...play("a"), leaderId: null, evil: { ids, winner } };
}

describe("the Evil ground pools", () => {
  it("lies under each Evil seat only, at the strength for the winner", () => {
    const { view, parent } = table();

    view.set(ending(["b"], "evil"));
    view.settle();

    expect(pools(parent)).toEqual([{ x: 4, opacity: EVIL_POOL_OPACITY.evil }]);

    view.set(ending(["b"], "good"));
    view.settle();

    expect(pools(parent)).toEqual([{ x: 4, opacity: EVIL_POOL_OPACITY.good }]);
  });

  it("is absent before the roles turn over", () => {
    const { view, parent } = table();

    view.set({ ...play("a"), leaderId: null, evil: null });
    view.settle();

    expect(pools(parent)).toEqual([]);
  });

  it("grows in over frames and fades when the room leaves the ending", () => {
    const { view, parent } = table();

    view.set(ending(["a", "b"], "evil"));
    view.update(0.1, 0, null);
    const rising = pools(parent);

    expect(rising).toHaveLength(2);
    expect(rising[0]?.opacity).toBeGreaterThan(0);
    expect(rising[0]?.opacity).toBeLessThan(EVIL_POOL_OPACITY.evil);

    view.settle();
    view.set(null);
    view.update(0.05, 0, null);

    expect(pools(parent)[0]?.opacity).toBeLessThan(EVIL_POOL_OPACITY.evil);

    view.settle();

    expect(pools(parent)).toEqual([]);
  });
});

function struck(tone: "fail" | "neutral"): TablePlay {
  return {
    ...play("a"),
    leaderId: null,
    mark: { id: "b", solid: true, tone },
  };
}

describe("the Assassin's strike ring", () => {
  it("stays red until the roles turn over, then fades to neutral over frames", () => {
    const { view } = table();

    view.set(struck("fail"));
    view.settle();

    expect(view.strike()).toBe("fail");

    view.set(struck("neutral"));
    view.update(0.1, 0, null);

    expect(view.strike()).toBe("fading");

    view.update(1, 0, null);

    expect(view.strike()).toBe("neutral");
  });

  it("turns neutral at once when motion is reduced", () => {
    const { view } = table();

    view.set(struck("fail"));
    view.settle();
    view.set(struck("neutral"));
    view.update(1 / 60, 0, null, true);

    expect(view.strike()).toBe("neutral");
  });

  it("is no strike while the ring is still dashed or marks the Lady's pick", () => {
    const { view } = table();

    view.set({
      ...struck("fail"),
      mark: { id: "b", solid: false, tone: "fail" },
    });
    view.settle();

    expect(view.strike()).toBeNull();

    view.set({
      ...struck("fail"),
      mark: { id: "b", solid: true, tone: "lady" },
    });
    view.settle();

    expect(view.strike()).toBeNull();
  });
});
