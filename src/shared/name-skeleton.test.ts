import { describe, expect, it } from "vitest";
import { nameSkeleton } from "./name-skeleton";

describe("nameSkeleton", () => {
  it.each([
    ["Alice ", "alice"],
    ["White Cloak", "White Clоak"],
    ["white cloαk", "White Cloak"],
    ["José", "Jose"],
    ["Анна", "Anna"],
    ["Ｗren", "Wren"],
    ["Mira Vale", "miravale"],
    ["Нal", "Hal"],
    ["Ηal", "Hal"],
    ["Νora", "Nora"],
    ["Υuri", "Yuri"],
    ["Μira", "Mira"],
    ["Ζara", "Zara"],
    ["ϲara", "cara"],
    ["Dieɡo", "Diego"],
    ["ɑnna", "anna"],
    ["Mօrgan", "Morgan"],
    ["Ꮃren", "Wren"],
    ["R0wan", "Rowan"],
    ["Zoё", "Zoë"],
    ["Wrenㅤ", "Wren"],
    ["Wrenﾠ", "Wren"],
  ])("reads %j and %j as the same name", (a, b) => {
    expect(nameSkeleton(a)).toBe(nameSkeleton(b));
  });

  it.each([
    ["Иван", "Ivan"],
    ["Ansel", "Ansei"],
    ["Ωmega", "Omega"],
    ["シン", "ジン"],
    ["しん", "じん"],
    ["タン", "ダン"],
    ["ハク", "パク"],
    ["けんし", "けんじ"],
    ["ดำ", "ดา"],
    ["Андрей", "Андреи"],
  ])("tells %j and %j apart", (a, b) => {
    expect(nameSkeleton(a)).not.toBe(nameSkeleton(b));
  });
});
