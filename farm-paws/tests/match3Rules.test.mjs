import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  createPetMatch3Round,
  playPetMatch3Swap,
  replayPetMatch3
} from "../src/match3Rules.js";

const vector = JSON.parse(
  readFileSync(new URL("./match3Vector.json", import.meta.url), "utf8")
);

test("Match-3 animates the same seeded round that the server rewards", () => {
  const round = createPetMatch3Round(vector.seed);
  assert.deepEqual(round.board, vector.initialBoard);
  const waves = vector.moves.map(([from, to]) => {
    let count = 0;
    assert.equal(playPetMatch3Swap(round, from, to, ({ board, clear, drops }) => {
      count++;
      assert.equal(board.length, 49);
      assert.ok(clear.length >= 3);
      assert.ok(drops.length >= clear.length);
    }), true);
    return count;
  });
  assert.equal(waves[1], 4);
  const { apples, yarn, movesUsed, completed } = round;
  const replay = replayPetMatch3(vector.seed, vector.moves);
  assert.deepEqual(replay, vector.expected);
  assert.deepEqual({ apples, yarn, movesUsed, completed, score: replay.score }, replay);
});
