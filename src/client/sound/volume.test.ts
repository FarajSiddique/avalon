import { describe, expect, it } from "vitest";
import {
  clampVolume,
  DEFAULT_VOLUME,
  parseVolume,
  volumeGain,
  volumeToRestore,
} from "./volume";

describe("volume", () => {
  it("reads a stored level, and falls back to full for nothing or junk", () => {
    expect(parseVolume("40")).toBe(40);
    expect(parseVolume(null)).toBe(DEFAULT_VOLUME);
    expect(parseVolume("")).toBe(DEFAULT_VOLUME);
    expect(parseVolume("loud")).toBe(DEFAULT_VOLUME);
  });

  it("keeps a level whole and between 0 and 100", () => {
    expect(clampVolume(-5)).toBe(0);
    expect(clampVolume(140)).toBe(100);
    expect(clampVolume(33.6)).toBe(34);
    expect(clampVolume(Number.NaN)).toBe(DEFAULT_VOLUME);
  });

  it("follows a squared curve so half way sounds about half as loud", () => {
    expect(volumeGain(100)).toBe(1);
    expect(volumeGain(50)).toBe(0.25);
    expect(volumeGain(0)).toBe(0);
  });

  it("unmuting from 0 brings back the last level heard", () => {
    expect(volumeToRestore(60, 30)).toBe(60);
    expect(volumeToRestore(0, 30)).toBe(30);
    expect(volumeToRestore(0, 0)).toBe(DEFAULT_VOLUME);
  });
});
