import type { FarmPawsLang } from "./i18n";

type Match3Copy = {
  walk: string;
  board: string;
  apples: string;
  yarn: string;
  moves: string;
  tiles: readonly [string, string, string, string, string];
  cell: (row: number, column: number, tile: string) => string;
  swapHint: string;
  adjacentHint: string;
  invalid: string;
  next: string;
  cascade: (count: number) => string;
  won: string;
  ended: string;
};

export const match3Copy: Record<FarmPawsLang, Match3Copy> = {
  ru: {
    walk: "Прогулка питомца",
    board: "Поле семь на семь",
    apples: "Яблоки",
    yarn: "Клубки",
    moves: "Ходы",
    tiles: ["Яблоко", "Косточка", "Клубок", "Лист", "Печенье"],
    cell: (row, column, tile) => row + " ряд, " + column + " клетка. " + tile,
    swapHint: "Нажми две соседние фишки",
    adjacentHint: "Выбери соседнюю фишку",
    invalid: "Ряд не собрался. Ход сохранён.",
    next: "Выбери следующий ход",
    cascade: count => "Каскад ×" + count,
    won: "Обе цели выполнены!",
    ended: "Ходы закончились"
  },
  uk: {
    walk: "Прогулянка з улюбленцем",
    board: "Поле сім на сім",
    apples: "Яблука",
    yarn: "Клубки",
    moves: "Ходи",
    tiles: ["Яблуко", "Кісточка", "Клубок", "Листок", "Печиво"],
    cell: (row, column, tile) => row + " ряд, " + column + " клітинка. " + tile,
    swapHint: "Натисни дві сусідні фішки",
    adjacentHint: "Обери сусідню фішку",
    invalid: "Ряд не склався. Хід збережено.",
    next: "Обери наступний хід",
    cascade: count => "Каскад ×" + count,
    won: "Обидві цілі виконано!",
    ended: "Ходи закінчилися"
  },
  en: {
    walk: "Pet walk",
    board: "Seven-by-seven board",
    apples: "Apples",
    yarn: "Yarn",
    moves: "Moves",
    tiles: ["Apple", "Bone", "Yarn ball", "Leaf", "Cookie"],
    cell: (row, column, tile) => "Row " + row + ", column " + column + ". " + tile,
    swapHint: "Tap two neighbouring tiles",
    adjacentHint: "Choose a neighbouring tile",
    invalid: "No match. Move kept.",
    next: "Choose your next move",
    cascade: count => "Cascade ×" + count,
    won: "Both goals complete!",
    ended: "No moves left"
  }
};
