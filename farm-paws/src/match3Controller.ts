import "./match3.css";
import {
  type FarmPawsFinishPayload,
  type FarmPawsFinishResult,
  type FarmPawsRunSession,
  finishFarmPawsRun,
  startFarmPawsRun
} from "./api";
import { farmBackDecision, shouldEnableFarmClosingConfirmation } from "./farmNavigation";
import { type FarmPawsLang, type FarmPawsTextKey, tfp } from "./i18n";
import { match3Copy } from "./match3I18n";
import { createPetMatch3Round, playPetMatch3Swap, type PetMatch3Cascade } from "./match3Rules.js";
import { loadMatch3BestScore, saveMatch3BestScore } from "./storage";

type Match3ControllerOptions = {
  lang: FarmPawsLang;
  onBack: () => void;
};

type Match3Phase = "ready" | "starting" | "playing" | "animating" | "saving" | "saved" | "retry-save";

const SIZE = 7;
const TARGET = 12;
const MOVE_LIMIT = 12;
const ICONS = ["🍎", "🦴", "🧶", "🍃", "🍪"] as const;

export function mountMatch3Controller(root: HTMLElement, { lang, onBack }: Match3ControllerOptions): {
  destroy: () => void;
} {
  const copy = match3Copy[lang];
  const tr = (key: FarmPawsTextKey, vars: Record<string, string | number> = {}) => tfp(lang, key, vars);
  const eventController = new AbortController();
  const listenerOptions = { signal: eventController.signal };
  const animations = new Set<Animation>();
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const preview = createPetMatch3Round(8242)!;
  const moves: [number, number][] = [];
  let round = preview;
  let selected = -1;
  let phase: Match3Phase = "ready";
  let destroyed = false;
  let closingConfirmation = false;
  let run: FarmPawsRunSession | null = null;
  let startedAt = 0;
  let pendingPayload: FarmPawsFinishPayload | null = null;
  let startBlocked = false;

  root.innerHTML = '<section class="match3-screen" aria-labelledby="match3-heading">' +
    '<button type="button" class="back-button match3-back" data-match3-back></button>' +
    '<header class="match3-hero"><span class="match3-emblem" aria-hidden="true">🐾</span>' +
    '<div><span class="match3-label" data-match3-walk></span><h1 id="match3-heading"></h1></div></header>' +
    '<div class="match3-hud">' +
      '<div class="match3-goal match3-apple"><span aria-hidden="true">🍎</span>' +
      '<div><span class="match3-label" data-match3-apple-label></span><strong data-match3-apples></strong>' +
      '<div class="match3-meter" aria-hidden="true"><i data-match3-apple-bar></i></div></div></div>' +
      '<div class="match3-goal match3-yarn"><span aria-hidden="true">🧶</span>' +
      '<div><span class="match3-label" data-match3-yarn-label></span><strong data-match3-yarn></strong>' +
      '<div class="match3-meter" aria-hidden="true"><i data-match3-yarn-bar></i></div></div></div>' +
      '<div class="match3-turns"><strong data-match3-moves></strong><span class="match3-label" data-match3-moves-label></span></div>' +
    '</div>' +
    '<div class="match3-board" role="group" data-match3-board></div>' +
    '<footer class="match3-footer"><div class="match3-feedback" data-match3-feedback role="status"></div>' +
    '<p class="match3-reward" data-match3-reward role="status" hidden></p>' +
    '<button class="primary-button match3-start" type="button" data-match3-start></button></footer>' +
    '</section>';

  const backButton = root.querySelector<HTMLButtonElement>("[data-match3-back]")!;
  const startButton = root.querySelector<HTMLButtonElement>("[data-match3-start]")!;
  const board = root.querySelector<HTMLElement>("[data-match3-board]")!;
  const moveCounter = root.querySelector<HTMLElement>("[data-match3-moves]")!;
  const appleCounter = root.querySelector<HTMLElement>("[data-match3-apples]")!;
  const yarnCounter = root.querySelector<HTMLElement>("[data-match3-yarn]")!;
  const appleBar = root.querySelector<HTMLElement>("[data-match3-apple-bar]")!;
  const yarnBar = root.querySelector<HTMLElement>("[data-match3-yarn-bar]")!;
  const feedback = root.querySelector<HTMLElement>("[data-match3-feedback]")!;
  const reward = root.querySelector<HTMLElement>("[data-match3-reward]")!;
  backButton.textContent = tr("back_to_games");
  root.querySelector<HTMLElement>("[data-match3-walk]")!.textContent = copy.walk;
  root.querySelector<HTMLElement>("#match3-heading")!.textContent = tr("match3_title");
  root.querySelector<HTMLElement>("[data-match3-apple-label]")!.textContent = copy.apples;
  root.querySelector<HTMLElement>("[data-match3-yarn-label]")!.textContent = copy.yarn;
  root.querySelector<HTMLElement>("[data-match3-moves-label]")!.textContent = copy.moves;
  board.setAttribute("aria-label", copy.board);

  const cells = Array.from({ length: SIZE * SIZE }, (_, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "match3-tile";
    button.dataset.match3Cell = String(index);
    const piece = document.createElement("span");
    piece.className = "match3-piece";
    piece.setAttribute("aria-hidden", "true");
    button.append(piece);
    button.addEventListener("click", () => { void select(index); }, listenerOptions);
    board.append(button);
    return { button, piece };
  });

  function paintTiles(field: readonly number[]): void {
    for (const [index, { button, piece }] of cells.entries()) {
      const tile = field[index];
      if (button.dataset.tile === String(tile)) continue;
      button.dataset.tile = String(tile);
      button.setAttribute("aria-label", copy.cell(Math.floor(index / SIZE) + 1, index % SIZE + 1, copy.tiles[tile]));
      piece.textContent = ICONS[tile];
    }
  }

  function paintGoals(apples: number, yarn: number): void {
    appleCounter.textContent = Math.min(apples, TARGET) + " / " + TARGET;
    yarnCounter.textContent = Math.min(yarn, TARGET) + " / " + TARGET;
    appleBar.style.width = Math.min(100, 100 * apples / TARGET) + "%";
    yarnBar.style.width = Math.min(100, 100 * yarn / TARGET) + "%";
    moveCounter.textContent = String(MOVE_LIMIT - round.movesUsed);
  }

  function showFeedback(message: string, cascade = false): void {
    feedback.textContent = message;
    feedback.classList.toggle("match3-cascade", cascade);
  }

  function setClosingConfirmation(enabled: boolean): void {
    if (closingConfirmation === enabled) return;
    closingConfirmation = enabled;
    const webApp = window.Telegram?.WebApp;
    try {
      if (enabled) webApp?.enableClosingConfirmation?.();
      else webApp?.disableClosingConfirmation?.();
    } catch {
      // Older Telegram clients may expose an incomplete API.
    }
  }

  function farmPhase() {
    if (phase === "playing" || phase === "animating") return "input";
    if (phase === "ready" || phase === "starting") return "idle";
    return round.completed ? "won" : "failed";
  }

  function syncControls(): void {
    const mode = run?.mode ?? "local";
    const locked = phase === "starting" || phase === "saving" || phase === "animating";
    backButton.disabled = locked;
    startButton.hidden = phase === "playing" || phase === "animating" || phase === "saving" || startBlocked;
    startButton.disabled = locked;
    startButton.textContent = tr(phase === "retry-save" ? "retry_save"
      : phase === "saved" ? "retry_button"
        : phase === "starting" ? "start_busy"
          : run?.mode === "blocked" ? "retry_start" : "start_play");
    for (const [index, { button }] of cells.entries()) {
      button.setAttribute("aria-pressed", String(index === selected));
      button.disabled = phase !== "playing" && phase !== "animating";
      button.setAttribute("aria-disabled", String(phase !== "playing"));
    }
    setClosingConfirmation(shouldEnableFarmClosingConfirmation({
      mode,
      phase: farmPhase(),
      finishSucceeded: phase === "saved",
      isStartingRun: phase === "starting",
      hasTelegramInitData: Boolean(window.Telegram?.WebApp?.initData)
    }));
  }

  function blockedText(session: FarmPawsRunSession): string {
    if (session.code === "daily_limit") {
      const limit = session.dailyLimit;
      const used = Math.min(session.dailyStarts ?? limit ?? 0, limit ?? 0);
      return tr("blocked_daily_limit", { attempts: limit ? " (" + used + "/" + limit + ")" : "" });
    }
    if (session.code === "no_pet") return tr("blocked_no_pet");
    if (session.code === "pet_dead") return tr("blocked_pet_dead");
    if (session.code === "pet_changed") return tr("blocked_pet_changed");
    if (session.code === "not_enough_energy") return tr("blocked_not_enough_energy");
    if (session.code === "start_unavailable") return tr("blocked_unavailable");
    return tr("blocked_default");
  }

  async function start(): Promise<void> {
    if (phase !== "ready" && phase !== "saved") return;
    phase = "starting";
    reward.hidden = true;
    syncControls();
    const session = await startFarmPawsRun(loadMatch3BestScore(), "match3");
    if (destroyed) return;
    run = session;
    const seed = session.mode === "local" ? crypto.getRandomValues(new Uint32Array(1))[0] : session.seed;
    const newRound = seed == null ? null : createPetMatch3Round(seed);
    if (session.mode === "blocked" || !newRound) {
      phase = "ready";
      startBlocked = session.mode === "blocked" && session.code !== "start_unavailable";
      showFeedback(session.mode === "blocked" ? blockedText(session) : tr("blocked_unavailable"));
      syncControls();
      return;
    }
    if (session.mode === "server") saveMatch3BestScore(session.bestScore);
    round = newRound;
    moves.length = 0;
    selected = -1;
    pendingPayload = null;
    startedAt = performance.now();
    phase = "playing";
    paintTiles(round.board);
    paintGoals(round.apples, round.yarn);
    showFeedback(copy.swapHint);
    syncControls();
    cells[0].button.focus({ preventScroll: true });
  }

  async function animate(element: HTMLElement, keyframes: Keyframe[], duration: number, easing = "ease-out"): Promise<void> {
    if (reduceMotion.matches || typeof element.animate !== "function") return;
    const animation = element.animate(keyframes, { duration, easing });
    animations.add(animation);
    try { await animation.finished; }
    catch { /* Destroying the controller cancels its animations. */ }
    finally { animations.delete(animation); }
  }

  async function animateSwap(from: number, to: number, valid: boolean): Promise<void> {
    const fromRect = cells[from].button.getBoundingClientRect();
    const toRect = cells[to].button.getBoundingClientRect();
    const dx = toRect.left - fromRect.left;
    const dy = toRect.top - fromRect.top;
    const slide = (element: HTMLElement, x: number, y: number) => {
      const frames = [{ transform: "translate(0, 0)" }, { transform: "translate(" + x + "px, " + y + "px)" }];
      if (!valid) frames.push({ transform: "translate(0, 0)" });
      return animate(element, frames, valid ? 160 : 230, "ease-in-out");
    };
    cells[from].button.dataset.moving = "";
    cells[to].button.dataset.moving = "";
    await Promise.all([slide(cells[from].piece, dx, dy), slide(cells[to].piece, -dx, -dy)]);
    delete cells[from].button.dataset.moving;
    delete cells[to].button.dataset.moving;
  }

  async function animateCascade(cascade: PetMatch3Cascade, number: number): Promise<void> {
    if (number > 1) {
      showFeedback(copy.cascade(number), true);
      void animate(feedback, [
        { transform: "scale(.88)" }, { transform: "scale(1.09)" }, { transform: "scale(1)" }
      ], 220);
    }
    await Promise.all(cascade.clear.map(index => animate(cells[index].piece, [
      { transform: "scale(1)", opacity: 1 },
      { transform: "scale(1.14)", opacity: 1, offset: 0.32 },
      { transform: "scale(.36)", opacity: 0 }
    ], 165)));
    if (destroyed) return;
    paintTiles(cascade.board);
    paintGoals(cascade.apples, cascade.yarn);
    const step = cells[SIZE].button.offsetTop - cells[0].button.offsetTop;
    await Promise.all(cascade.drops.map(([index, rows]) => animate(cells[index].piece, [
      { transform: "translateY(" + (-step * rows) + "px)" }, { transform: "translateY(0)" }
    ], 180 + rows * 11, "cubic-bezier(.38,.02,.68,1)")));
  }

  async function select(index: number): Promise<void> {
    if (phase !== "playing") return;
    if (selected === index) {
      selected = -1;
      showFeedback(copy.swapHint);
      syncControls();
      return;
    }
    const from = selected;
    const distance = from < 0 ? 0 : Math.abs(from % SIZE - index % SIZE) +
      Math.abs(Math.floor(from / SIZE) - Math.floor(index / SIZE));
    if (distance !== 1) {
      selected = index;
      showFeedback(copy.adjacentHint);
      syncControls();
      return;
    }
    selected = -1;
    const before = round.board.slice();
    const applesBefore = round.apples;
    const yarnBefore = round.yarn;
    const cascades: PetMatch3Cascade[] = [];
    const valid = playPetMatch3Swap(round, from, index, step => { cascades.push(step); });
    phase = "animating";
    syncControls();
    await animateSwap(from, index, valid);
    if (destroyed) return;
    if (!valid) {
      phase = "playing";
      showFeedback(copy.invalid);
      syncControls();
      return;
    }
    moves.push([from, index]);
    [before[from], before[index]] = [before[index], before[from]];
    paintTiles(before);
    paintGoals(applesBefore, yarnBefore);
    showFeedback("");
    for (const [step, cascade] of cascades.entries()) {
      await animateCascade(cascade, step + 1);
      if (destroyed) return;
    }
    paintTiles(round.board);
    if (round.completed || round.movesUsed === MOVE_LIMIT) {
      showFeedback(round.completed ? copy.won : copy.ended);
      pendingPayload = {
        score: 0, round: 1, hpLeft: 0,
        durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
        moves: moves.slice()
      };
      await finish();
    } else {
      phase = "playing";
      showFeedback(cascades.length > 1 ? copy.cascade(cascades.length) : copy.next, cascades.length > 1);
      syncControls();
    }
  }

  function resultText(result: FarmPawsFinishResult): string {
    if (!result.ok) return tr("reward_not_saved");
    if (result.mode === "local") return tr("reward_local");
    if (result.refunded) return tr("zero_attempt_refunded");
    if (result.xpReward === null && result.duplicate) return tr("reward_already_saved");
    return tr("reward_ok", { xp: result.xpReward ?? 0 });
  }

  async function finish(): Promise<void> {
    if (!run || !pendingPayload || phase === "saving") return;
    phase = "saving";
    reward.hidden = false;
    reward.textContent = tr("reward_saving");
    syncControls();
    const result = await finishFarmPawsRun(run, pendingPayload);
    if (destroyed) return;
    if (result.ok && result.mode === "server" && result.bestScore !== null) {
      saveMatch3BestScore(result.bestScore);
    }
    phase = result.ok ? "saved" : "retry-save";
    reward.textContent = resultText(result);
    syncControls();
    startButton.focus({ preventScroll: true });
  }

  backButton.addEventListener("click", () => {
    const decision = farmBackDecision({
      mode: run?.mode ?? "local",
      phase: farmPhase(),
      isStartingRun: phase === "starting" || phase === "animating",
      finishPending: phase === "saving",
      hasUnsavedServerResult: phase === "retry-save"
    });
    if (decision === "blocked") return;
    if (decision === "confirm-run" && !window.confirm(tr("leave_run_confirm"))) return;
    if (decision === "confirm-unsaved" && !window.confirm(tr("leave_unsaved_confirm"))) return;
    onBack();
  }, listenerOptions);
  startButton.addEventListener("click", () => {
    if (phase === "retry-save") void finish();
    else void start();
  }, listenerOptions);

  paintTiles(preview.board);
  paintGoals(0, 0);
  showFeedback(window.Telegram?.WebApp?.initData ? tr("tetris_attempt_note") : tr("tetris_local_note"));
  syncControls();

  return {
    destroy() {
      destroyed = true;
      eventController.abort();
      for (const animation of animations) animation.cancel();
      setClosingConfirmation(false);
    }
  };
}
