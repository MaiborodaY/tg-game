import type { SnakeMapId } from "./snakeState";

// Start clean: v1 records may contain a different game's shared server best.
const BEST_SCORE_KEY = "farm-paws-best-score-v2";
const SNAKE_BEST_SCORE_KEY = "farm-paws-snake-best-score-v3";
const TETRIS_BEST_SCORE_KEY = "farm-paws-tetris-best-score-v2";
const MATCH3_BEST_SCORE_KEY = "farm-paws-match3-best-score-v1";
const TETRIS_AUDIO_ENABLED_KEY = "farm-paws-tetris-audio-enabled-v1";

export function loadBestScore(): number {
  return loadScore(BEST_SCORE_KEY);
}

export function saveBestScore(score: number): void {
  saveScore(BEST_SCORE_KEY, score);
}

export function loadSnakeBestScore(mapId: SnakeMapId = "garden"): number {
  return loadScore(`${SNAKE_BEST_SCORE_KEY}-${mapId}`);
}

export function saveSnakeBestScore(score: number, mapId: SnakeMapId = "garden"): void {
  saveScore(`${SNAKE_BEST_SCORE_KEY}-${mapId}`, score);
}

export function loadTetrisBestScore(): number {
  return loadScore(TETRIS_BEST_SCORE_KEY);
}

export function saveTetrisBestScore(score: number): void {
  saveScore(TETRIS_BEST_SCORE_KEY, score);
}

export function loadMatch3BestScore(): number {
  return loadScore(MATCH3_BEST_SCORE_KEY);
}

export function saveMatch3BestScore(score: number): void {
  if (score > loadMatch3BestScore()) saveScore(MATCH3_BEST_SCORE_KEY, score);
}

export function loadTetrisAudioEnabled(): boolean {
  try {
    const stored = window.localStorage.getItem(TETRIS_AUDIO_ENABLED_KEY);
    if (stored === "0") return false;
    return true;
  } catch {
    return true;
  }
}

export function saveTetrisAudioEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(TETRIS_AUDIO_ENABLED_KEY, enabled ? "1" : "0");
  } catch {
    // Sound preference persistence is optional in restricted WebViews.
  }
}

function loadScore(key: string): number {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = Number.parseInt(raw || "0", 10);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  } catch {
    return 0;
  }
}

function saveScore(key: string, score: number): void {
  try {
    window.localStorage.setItem(key, String(Math.max(0, Math.floor(score))));
  } catch {
    // Local storage can be blocked in some browser modes; the prototype still works without persistence.
  }
}
