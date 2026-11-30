const WIDTH = 7;
const CELL_COUNT = WIDTH * WIDTH;
const TILE_TYPES = 5;
const APPLE = 0;
const YARN = 2;
const TARGET = 12;
const MOVE_LIMIT = 12;
const XP_PER_TARGET = 15;
const UINT32_RANGE = 2 ** 32;

function isValidSeed(seed) {
  return Number.isInteger(seed) && seed >= 0 && seed < UINT32_RANGE;
}

function tileStream(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor(seed / UINT32_RANGE * TILE_TYPES);
  };
}

function matchedCells(board) {
  const clear = new Set();
  for (let i = 0; i < CELL_COUNT; i++) {
    const type = board[i];
    if (i % WIDTH < WIDTH - 2 && board[i + 1] === type && board[i + 2] === type) {
      clear.add(i).add(i + 1).add(i + 2);
    }
    if (i < CELL_COUNT - 2 * WIDTH && board[i + WIDTH] === type && board[i + 2 * WIDTH] === type) {
      clear.add(i).add(i + WIDTH).add(i + 2 * WIDTH);
    }
  }
  return clear;
}

function swap(board, from, to) {
  [board[from], board[to]] = [board[to], board[from]];
}

function hasMove(board) {
  for (let from = 0; from < CELL_COUNT; from++) {
    const right = from % WIDTH < WIDTH - 1 ? from + 1 : CELL_COUNT;
    for (const to of [right, from + WIDTH]) {
      if (to >= CELL_COUNT || board[from] === board[to]) continue;
      swap(board, from, to);
      const matches = matchedCells(board).size > 0;
      swap(board, from, to);
      if (matches) return true;
    }
  }
  return false;
}

function fillBoard(drawTile) {
  let board;
  do {
    board = [];
    for (let i = 0; i < CELL_COUNT; i++) {
      let type;
      do {
        type = drawTile();
      } while ((i % WIDTH >= 2 && board[i - 1] === type && board[i - 2] === type) ||
        (i >= 2 * WIDTH && board[i - WIDTH] === type && board[i - 2 * WIDTH] === type));
      board.push(type);
    }
  } while (!hasMove(board));
  return board;
}

function refill(board, clear, drawTile, drops) {
  for (let col = 0; col < WIDTH; col++) {
    let to = CELL_COUNT - WIDTH + col;
    for (let from = to; from >= 0; from -= WIDTH) {
      if (clear.has(from)) continue;
      board[to] = board[from];
      if (from !== to) drops?.push([to, (to - from) / WIDTH]);
      to -= WIDTH;
    }
    const newCount = Math.floor(to / WIDTH) + 1;
    for (; to >= 0; to -= WIDTH) {
      board[to] = drawTile();
      drops?.push([to, newCount]);
    }
  }
}

function adjacentCells(from, to) {
  if (!Number.isInteger(from) || !Number.isInteger(to) ||
      from < 0 || to < 0 || from >= CELL_COUNT || to >= CELL_COUNT) {
    return false;
  }
  const columns = Math.abs(from % WIDTH - to % WIDTH);
  const rows = Math.abs(Math.floor(from / WIDTH) - Math.floor(to / WIDTH));
  return columns + rows === 1;
}

export function createPetMatch3Board(seed) {
  return createPetMatch3Round(seed)?.board ?? null;
}

export function createPetMatch3Round(seed) {
  if (!isValidSeed(seed)) return null;
  const drawTile = tileStream(seed);
  return { drawTile, board: fillBoard(drawTile), apples: 0, yarn: 0, movesUsed: 0, completed: false };
}

export function playPetMatch3Swap(round, from, to, onCascade) {
  if (round.completed || round.movesUsed >= MOVE_LIMIT || !adjacentCells(from, to)) return false;
  const { board, drawTile } = round;
  swap(board, from, to);
  let clear = matchedCells(board);
  if (clear.size === 0) {
    swap(board, from, to);
    return false;
  }

  round.movesUsed++;
  while (clear.size > 0) {
    for (const cell of clear) {
      if (board[cell] === APPLE) round.apples++;
      if (board[cell] === YARN) round.yarn++;
    }
    const drops = onCascade ? [] : null;
    refill(board, clear, drawTile, drops);
    onCascade?.({ board: board.slice(), clear: [...clear], drops, apples: round.apples, yarn: round.yarn });
    clear = matchedCells(board);
  }

  round.completed = round.apples >= TARGET && round.yarn >= TARGET;
  if (!round.completed && round.movesUsed < MOVE_LIMIT && !hasMove(board)) {
    round.board = fillBoard(drawTile);
  }
  return true;
}

export function replayPetMatch3(seed, moves) {
  if (!Array.isArray(moves) || moves.length === 0 || moves.length > MOVE_LIMIT) return null;
  const round = createPetMatch3Round(seed);
  if (!round) return null;
  for (const move of moves) {
    if (!Array.isArray(move) || move.length !== 2 || !playPetMatch3Swap(round, move[0], move[1])) return null;
  }
  const { apples, yarn, movesUsed, completed } = round;
  if (!completed && movesUsed !== MOVE_LIMIT) return null;

  const targetTotal = Math.min(apples, TARGET) + Math.min(yarn, TARGET);
  const score = Math.floor(XP_PER_TARGET * targetTotal / TARGET);
  return { apples, yarn, movesUsed, completed, score };
}
