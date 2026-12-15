import { Color, Group, Vector3 } from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { frameSeconds } from "../frame-clock";
import { Bin } from "../kit";
import type { Palette } from "../palette";
import type { Seating, Standing } from "../seating";
import type { TablePlay } from "../types";
import { TablePlayView } from "./table-play";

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

  it("stays hidden and in place on a frame stamped before the last one", () => {
    const { view, crown } = table();

    view.set(null);
    view.settle();
    view.update(frameSeconds(1000, 21_000), 0, null);

    expect(crown()?.visible).toBe(false);
    expect(crown()?.scale.x).toBe(1);
    expect(crown()?.position.x).toBe(0);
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

function gathering(gather: number | null): TablePlay {
  return {
    ...withCards(2, { cardsSettled: true }),
    shot: "table",
    gather,
  };
}

function shownCards(parent: Group): number {
  let count = 0;

  parent.traverse((node) => {
    if (node.name === "quest-card" && node.parent?.visible) {
      count += 1;
    }
  });

  return count;
}

describe("the card sweep", () => {
  it("flies the face-up cards into the moon, then lets it change", () => {
    const { cards, parent } = cardsTable();

    cards.set(withCards(2, { cardsSettled: true }));
    land(cards);
    cards.set(gathering(1));

    expect(cards.sweeping()).toBe(1);
    cards.update(0.3, 0, null);
    expect(shownCards(parent)).toBe(2);
    expect(cards.sweeping()).toBe(1);

    for (let i = 0; i < 30; i += 1) {
      cards.update(1 / 60, i / 60, null);
    }

    expect(cards.sweeping()).toBeNull();
    expect(shownCards(parent)).toBe(0);
  });

  it("is done well inside the time the reveal leaves it", () => {
    const { cards } = cardsTable();

    cards.set(withCards(2, { cardsSettled: true }));
    land(cards);
    cards.set(gathering(0));

    for (let i = 0; i < 43; i += 1) {
      cards.update(1 / 60, i / 60, null);
    }

    expect(cards.sweeping()).toBeNull();
  });

  it("does not bring the cards back once they are gone", () => {
    const { cards, parent } = cardsTable();

    cards.set(withCards(2, { cardsSettled: true }));
    land(cards);
    cards.set(gathering(0));
    land(cards);
    cards.set({ ...gathering(null), cards: null, cardsShown: 0 });
    cards.update(1 / 60, 0, null);

    expect(shownCards(parent)).toBe(0);
  });

  it("skips the flight when settled", () => {
    const { cards, parent } = cardsTable();

    cards.set(withCards(2, { cardsSettled: true }));
    land(cards);
    cards.set(gathering(0));
    cards.settle();

    expect(cards.sweeping()).toBeNull();
    expect(shownCards(parent)).toBe(0);
  });

  it("keeps the flight going through a camera cut", () => {
    const { cards, parent } = cardsTable();

    cards.set(withCards(2, { cardsSettled: true }));
    land(cards);
    cards.set(gathering(0));
    cards.settle(true);

    expect(cards.sweeping()).toBe(0);
    cards.update(0.2, 0, null);
    expect(shownCards(parent)).toBe(2);

    for (let i = 0; i < 43; i += 1) {
      cards.update(1 / 60, i / 60, null);
    }

    expect(cards.sweeping()).toBeNull();
    expect(shownCards(parent)).toBe(0);
  });

  it("ends the flight when the reveal reaches its landing mark", () => {
    const { cards, parent } = cardsTable();

    cards.set(withCards(2, { cardsSettled: true }));
    land(cards);
    cards.set(gathering(0));
    cards.update(1 / 60, 0, null);
    expect(cards.sweeping()).toBe(0);
    cards.set({ ...gathering(0), landed: true });
    cards.update(1 / 60, 0, null);

    expect(cards.sweeping()).toBeNull();
    expect(shownCards(parent)).toBe(0);
  });

  it("ends the flight when the reveal is skipped", () => {
    const { cards } = cardsTable();

    cards.set(withCards(2, { cardsSettled: true }));
    land(cards);
    cards.set(gathering(0));
    cards.set({ ...gathering(0), skipped: true });

    expect(cards.sweeping()).toBeNull();
  });

  it("skips the flight when the play arrives already gathered", () => {
    const { cards, parent } = cardsTable();

    cards.set(gathering(2));
    cards.update(1 / 60, 0, null);

    expect(cards.sweeping()).toBeNull();
    expect(shownCards(parent)).toBe(0);
  });
});
