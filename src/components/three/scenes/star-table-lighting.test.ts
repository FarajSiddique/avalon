import { describe, expect, it } from "vitest";
import { defaults, parseSettings } from "../scene-settings";
import { BASE_LIGHT, lightLevels } from "./star-table-lighting";

const SEEDED = parseSettings(
  JSON.stringify({ moon: 1.9, fill: 1.8, mist: 0.5, fog: 0.25, bloom: 1.9 }),
);

describe("the Star Table's light levels", () => {
  it("uses the approved base lighting with the default settings", () => {
    expect(lightLevels(defaults, 1, 0)).toEqual({
      hemisphere: 1.6,
      moon: 1.56,
      rim: 1.05,
      fill: 0.55,
      mist: 0.31,
      fog: 0.012,
      bloom: 0.51,
    });
    expect(lightLevels(defaults, 1, 1).fill).toBeCloseTo(1.65);
  });

  it("scales moonlight, portrait fill, mist, fog and bloom by the saved settings", () => {
    const levels = lightLevels(SEEDED, 1, 1);

    expect(levels.moon).toBeCloseTo(BASE_LIGHT.moon * 1.9);
    expect(levels.fill).toBeCloseTo(
      (BASE_LIGHT.fill + BASE_LIGHT.fillAtTable) * 1.8,
    );
    expect(levels.mist).toBeCloseTo(BASE_LIGHT.mist * 0.5);
    expect(levels.fog).toBeCloseTo(BASE_LIGHT.fog * 0.25);
    expect(levels.bloom).toBeCloseTo(BASE_LIGHT.bloom * 1.9);
    expect(levels.hemisphere).toBe(BASE_LIGHT.hemisphere);
    expect(levels.rim).toBe(BASE_LIGHT.rim);
  });

  it("dims the hemisphere, moonlight and rim light with the ending, but not the portrait fill or the atmosphere", () => {
    const day = lightLevels(SEEDED, 1, 1);
    const night = lightLevels(SEEDED, 0.25, 1);

    expect(night.hemisphere).toBeCloseTo(day.hemisphere * 0.25);
    expect(night.moon).toBeCloseTo(day.moon * 0.25);
    expect(night.rim).toBeCloseTo(day.rim * 0.25);
    expect(night.fill).toBe(day.fill);
    expect(night.mist).toBe(day.mist);
    expect(night.fog).toBe(day.fog);
    expect(night.bloom).toBe(day.bloom);
  });

  it("turns each setting fully off at zero", () => {
    const off = parseSettings(
      JSON.stringify({ moon: 0, fill: 0, mist: 0, fog: 0, bloom: 0 }),
    );

    expect(lightLevels(off, 1, 1)).toMatchObject({
      moon: 0,
      fill: 0,
      mist: 0,
      fog: 0,
      bloom: 0,
    });
  });

  it("raises the portrait fill as the camera arrives at the table", () => {
    expect(lightLevels(SEEDED, 1, 0).fill).toBeCloseTo(BASE_LIGHT.fill * 1.8);
    expect(lightLevels(SEEDED, 1, 0.5).fill).toBeCloseTo(
      (BASE_LIGHT.fill + BASE_LIGHT.fillAtTable / 2) * 1.8,
    );
  });

  it("writes into the frame's reused object", () => {
    const out = lightLevels(defaults, 1, 0);

    expect(lightLevels(SEEDED, 0.5, 1, out)).toBe(out);
    expect(out.moon).toBeCloseTo(BASE_LIGHT.moon * 1.9 * 0.5);
  });
});
