import { describe, expect, it } from "vitest";
import { DEFAULT_AVATAR, type Avatar } from "./avatar";
import {
  avatarInputSchema,
  createRoomSchema,
  joinRoomSchema,
  settingsSchema,
} from "./schemas";

const look: Avatar = {
  body: "male",
  skin: "starborn",
  cloak: "moss",
  headwear: "helm",
  emblem: "key",
};

const { cloak: _cloak, ...noCloak } = DEFAULT_AVATAR;

const invalidLooks: Array<[string, unknown]> = [
  ["an unknown cloak", { ...DEFAULT_AVATAR, cloak: "crimson" }],
  ["a missing trait", noCloak],
  ["a string", "hood"],
];

describe("the look on create and join", () => {
  it.each([
    ["joinRoomSchema", joinRoomSchema],
    ["createRoomSchema", createRoomSchema],
  ])("%s: no look gives no look", (_name, schema) => {
    expect(schema.parse({ name: "Ansel" })).toEqual({
      name: "Ansel",
      avatar: undefined,
    });
  });

  it.each([
    ["joinRoomSchema", joinRoomSchema],
    ["createRoomSchema", createRoomSchema],
  ])("%s: a valid look is kept", (_name, schema) => {
    expect(schema.parse({ name: "Ansel", avatar: look }).avatar).toEqual(look);
  });

  it.each(invalidLooks)(
    "%s is dropped and the join still parses",
    (_case, avatar) => {
      const parsed = joinRoomSchema.safeParse({ name: "Ansel", avatar });

      expect(parsed.success).toBe(true);
      expect(parsed.data).toEqual({ name: "Ansel", avatar: undefined });
    },
  );

  it.each(invalidLooks)(
    "%s is dropped and the create still parses",
    (_case, avatar) => {
      const parsed = createRoomSchema.safeParse({ name: "Ansel", avatar });

      expect(parsed.success).toBe(true);
      expect(parsed.data?.avatar).toBeUndefined();
    },
  );

  it("an invalid name still fails, look or not", () => {
    expect(joinRoomSchema.safeParse({ name: "", avatar: look }).success).toBe(
      false,
    );
  });
});

describe("lobby:avatar", () => {
  it("accepts a valid look", () => {
    expect(avatarInputSchema.parse({ avatar: look })).toEqual({ avatar: look });
  });

  it("accepts the white cloak", () => {
    const white: Avatar = { ...look, cloak: "white" };

    expect(avatarInputSchema.parse({ avatar: white })).toEqual({
      avatar: white,
    });
  });

  it("accepts the wizard hat and refuses a crown", () => {
    const wizard: Avatar = { ...look, headwear: "wizard" };

    expect(avatarInputSchema.parse({ avatar: wizard })).toEqual({
      avatar: wizard,
    });
    expect(
      avatarInputSchema.safeParse({ avatar: { ...look, headwear: "crown" } })
        .success,
    ).toBe(false);
  });

  it.each(invalidLooks)("refuses %s", (_case, avatar) => {
    expect(avatarInputSchema.safeParse({ avatar }).success).toBe(false);
  });

  it("refuses a missing look", () => {
    expect(avatarInputSchema.safeParse({}).success).toBe(false);
  });

  it("drops extra traits, so only the five reach the room", () => {
    const parsed = avatarInputSchema.parse({
      avatar: { ...look, crown: "gold" },
    });

    expect(parsed.avatar).toEqual(look);
  });
});

describe("lobby:settings turn timer", () => {
  const base = { optionalRoles: [], ladyOfTheLake: false };

  it.each([null, 30, 60, 90, 120])("accepts %s", (turnTimer) => {
    expect(settingsSchema.parse({ ...base, turnTimer })).toEqual({
      ...base,
      turnTimer,
    });
  });

  it("accepts settings from a client that does not know the timer", () => {
    expect(settingsSchema.parse(base)).toEqual(base);
  });

  it.each([0, 45, 300, "60", -30])("refuses %s", (turnTimer) => {
    expect(settingsSchema.safeParse({ ...base, turnTimer }).success).toBe(
      false,
    );
  });
});

describe("names typed with separate accent marks", () => {
  it.each([
    ["joinRoomSchema", joinRoomSchema],
    ["createRoomSchema", createRoomSchema],
  ])("%s: keeps Zoe plus a combining umlaut as Zoë", (_name, schema) => {
    expect(schema.parse({ name: "Zoe\u0308" }).name).toBe("Zoë");
  });
});
