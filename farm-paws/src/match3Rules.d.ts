export type PetMatch3Round = {
  board: number[];
  apples: number;
  yarn: number;
  movesUsed: number;
  completed: boolean;
};

export type PetMatch3Cascade = Pick<PetMatch3Round, "board" | "apples" | "yarn"> & {
  clear: number[];
  drops: [index: number, rows: number][];
};

export function createPetMatch3Board(seed: number): number[] | null;
export function createPetMatch3Round(seed: number): PetMatch3Round | null;
export function playPetMatch3Swap(
  round: PetMatch3Round,
  from: number,
  to: number,
  onCascade?: (cascade: PetMatch3Cascade) => void
): boolean;
export function replayPetMatch3(
  seed: number,
  moves: readonly (readonly [number, number])[]
): (Omit<PetMatch3Round, "board"> & { score: number }) | null;
