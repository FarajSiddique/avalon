import { describe, expect, it } from "vitest";
import { sameName } from "./name-skeleton";

describe("sameName", () => {
  it.each([
    ["Alice ", "alice"],
    ["White Cloak", "White Clоak"],
    ["white cloαk", "White Cloak"],
    ["José", "Jose"],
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
