import { describe, expect, it } from "vitest";
import { sameName } from "./name-skeleton";

describe("sameName", () => {
  it.each([
    ["Alice ", "alice"],
    ["White Cloak", "White Clоak"],
    ["white cloαk", "White Cloak"],
    ["José", "Jose"],
    ["Zo\u0451", "Zo\u00EB"],
    ["Bj\u04E7rn", "Bj\u00F6rn"],
    ["Ram\u03CCn", "Ram\u00F3n"],
    ["Ana\u0457s", "Ana\u00EFs"],
    ["\u03F9ato", "Cato"],
    [
      "\u039D\u038A\u039A\u039F\u03A3 \u03A0\u0391\u03A0\u03A0\u0386\u03A3",
      "\u03BD\u03AF\u03BA\u03BF\u03C2 \u03C0\u03B1\u03C0\u03C0\u03AC\u03C2",
    ],
    ["Анна", "Anna"],
    ["Нина", "нина"],
    ["Νίκος", "νίκος"],
    ["Ｗren", "Wren"],
    ["Mira Vale", "miravale"],
    ["Нal", "Hal"],
    ["Ηal", "Hal"],
    ["Νora", "Nora"],
    ["Υuri", "Yuri"],
    ["Үuri", "Yuri"],
    ["Μira", "Mira"],
    ["Ζara", "Zara"],
    ["ϲara", "cara"],
    ["Dieɡo", "Diego"],
    ["ɑnna", "anna"],
    ["Mօrgan", "Morgan"],
    ["Տam", "Sam"],
    ["Ӏan", "Ian"],
    ["Ꮃren", "Wren"],
    ["Ꮋal", "Hal"],
    ["ꓧal", "Hal"],
    ["ꓪꓣꓰꓠ", "WREN"],
    ["R0wan", "Rowan"],
    ["Wrenㅤ", "Wren"],
    ["Wrenﾠ", "Wren"],
  ])("reads %j and %j as the same name", (a, b) => {
    expect(sameName(a, b)).toBe(true);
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
    ["Ўладзімер", "Уладзімер"],
    ["Їра", "Іра"],
  ])("tells %j and %j apart", (a, b) => {
    expect(sameName(a, b)).toBe(false);
  });
});
