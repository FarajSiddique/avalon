import { describe, expect, it } from "vitest";
import { normalizeName } from "@/shared/constants";
import {
  NAME_INVALID,
  NAME_MISSING,
  NAME_TOO_LONG,
  nameProblem,
} from "./form-field";

describe("nameProblem", () => {
  it("counts a name pasted with separate accent marks after they join their letters", () => {
    const pasted = "Ramo\u0301n Nun\u0303ez Pen\u0303a";

    expect(pasted.length).toBe(19);
    expect(nameProblem(normalizeName(pasted))).toBeNull();
  });

  it.each([
    ["", NAME_MISSING],
    ["Abcdefghijklmnopq", NAME_TOO_LONG],
    ["<b>", NAME_INVALID],
  ])("refuses %j", (name, problem) => {
    expect(nameProblem(name)).toBe(problem);
  });
});
