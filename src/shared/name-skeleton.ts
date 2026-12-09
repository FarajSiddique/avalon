const LOOK_ALIKES: ReadonlyMap<string, string> = new Map([
  ["А", "A"],
  ["В", "B"],
  ["Е", "E"],
  ["Н", "H"],
  ["І", "I"],
  ["Ј", "J"],
  ["К", "K"],
  ["М", "M"],
  ["О", "O"],
  ["Р", "P"],
  ["Ԛ", "Q"],
  ["Ѕ", "S"],
  ["С", "C"],
  ["Т", "T"],
  ["У", "Y"],
  ["Ԝ", "W"],
  ["Х", "X"],
  ["а", "a"],
  ["в", "b"],
  ["е", "e"],
  ["һ", "h"],
  ["і", "i"],
  ["ј", "j"],
  ["к", "k"],
  ["ӏ", "l"],
  ["м", "m"],
  ["н", "n"],
  ["о", "o"],
  ["р", "p"],
  ["ԛ", "q"],
  ["ѕ", "s"],
  ["с", "c"],
  ["т", "t"],
  ["у", "y"],
  ["ԝ", "w"],
  ["х", "x"],
  ["ԁ", "d"],
  ["Α", "A"],
  ["Β", "B"],
  ["Ε", "E"],
  ["Ζ", "Z"],
  ["Η", "H"],
  ["Ι", "I"],
  ["Κ", "K"],
  ["Μ", "M"],
  ["Ν", "N"],
  ["Ο", "O"],
  ["Ρ", "P"],
  ["Τ", "T"],
  ["Υ", "Y"],
  ["Χ", "X"],
  ["α", "a"],
  ["β", "b"],
  ["ε", "e"],
  ["η", "n"],
  ["ι", "i"],
  ["κ", "k"],
  ["ν", "v"],
  ["ο", "o"],
  ["ρ", "p"],
  ["τ", "t"],
  ["υ", "u"],
  ["χ", "x"],
  ["ω", "w"],
  ["ς", "c"],
  ["ɑ", "a"],
  ["ɡ", "g"],
  ["օ", "o"],
  ["Ꮃ", "W"],
  ["Ꭺ", "A"],
  ["ꓮ", "A"],
  ["Ꮟ", "b"],
  ["Ᏼ", "B"],
  ["ꓐ", "B"],
  ["ꮯ", "c"],
  ["Ꮯ", "C"],
  ["ꓚ", "C"],
  ["Ꮷ", "d"],
  ["ꓒ", "d"],
  ["Ꭰ", "D"],
  ["ꓓ", "D"],
  ["Ꭼ", "E"],
  ["ꓰ", "E"],
  ["ꓝ", "F"],
  ["Ꮐ", "G"],
  ["Ᏻ", "G"],
  ["ꓖ", "G"],
  ["Ꮒ", "h"],
  ["Ꮋ", "H"],
  ["ꓧ", "H"],
  ["ꭵ", "i"],
  ["Ꭵ", "i"],
  ["Ꭻ", "J"],
  ["ꓙ", "J"],
  ["Ꮶ", "K"],
  ["ꓗ", "K"],
  ["ꓲ", "I"],
  ["Ꮮ", "L"],
  ["ꓡ", "L"],
  ["Ꮇ", "M"],
  ["ꓟ", "M"],
  ["ꓠ", "N"],
  ["ꓳ", "O"],
  ["Ꮲ", "P"],
  ["ꓑ", "P"],
  ["ꮁ", "r"],
  ["Ꭱ", "R"],
  ["Ꮢ", "R"],
  ["ꓣ", "R"],
  ["ꮪ", "s"],
  ["Ꮥ", "S"],
  ["Ꮪ", "S"],
  ["ꓢ", "S"],
  ["Ꭲ", "T"],
  ["ꓔ", "T"],
  ["ꓴ", "U"],
  ["ꮩ", "v"],
  ["Ꮩ", "V"],
  ["ꓦ", "V"],
  ["ꮃ", "w"],
  ["ꮤ", "w"],
  ["Ꮤ", "W"],
  ["ꓪ", "W"],
  ["ꓫ", "X"],
  ["Ꭹ", "Y"],
  ["Ꮍ", "Y"],
  ["ꓬ", "Y"],
  ["ꮓ", "z"],
  ["Ꮓ", "Z"],
  ["ꓜ", "Z"],
  ["Ү", "Y"],
  ["Տ", "S"],
  ["Ԍ", "G"],
  ["Ϲ", "C"],
  ["Ϳ", "J"],
  ["հ", "h"],
  ["ս", "u"],
  ["ⵔ", "O"],
  ["Ӏ", "I"],
  ["0", "o"],
]);

function toLookAlikes(text: string): string {
  return Array.from(text, (letter) => LOOK_ALIKES.get(letter) ?? letter).join(
    "",
  );
}

function compatible(name: string): string {
  return Array.from(name, (letter) =>
    letter.normalize("NFKC") === letter
      ? letter
      : (LOOK_ALIKES.get(letter) ?? letter),
  )
    .join("")
    .normalize("NFKC");
}

function withoutSpaces(text: string): string {
  return text.replaceAll(/[\s\p{Default_Ignorable_Code_Point}]/gu, "");
}

function foldedKey(name: string): string {
  return toLookAlikes(
    withoutSpaces(compatible(name).toLowerCase())
      .normalize("NFD")
      .replaceAll(/(\p{Script=Latin})\p{M}+/gu, "$1")
      .normalize("NFC"),
  );
}

function visualKey(name: string): string {
  return withoutSpaces(
    toLookAlikes(toLookAlikes(compatible(name).normalize("NFD")).toLowerCase()),
  ).normalize("NFC");
}

export function sameName(a: string, b: string): boolean {
  return foldedKey(a) === foldedKey(b) || visualKey(a) === visualKey(b);
}
