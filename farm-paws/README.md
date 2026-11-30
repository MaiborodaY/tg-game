# Pet minigames

Farm Paws, Snake, Tetris and Match-3 share `/api/farm-paws/start` and
`/api/farm-paws/finish` and the bot's daily attempt limit.

## Match-3

- A round has twelve moves to collect twelve apples and twelve yarn balls.
  Swap adjacent tiles by tapping them. The board shows each cascade and fall.
- Telegram rounds take their seed from the server. Finish sends the accepted
  swaps and shows the XP returned by the bot. Retry keeps the same run and moves.
- `src/match3Rules.js` is the same rules module as `work-bot/src/PetMatch3.js`.
  Keep both copies and the test vector in sync. Publish after work-bot supports
  the new game and migration `0374` has been applied.

## Memory bonus checkpoints (2026-11-08)

- Clearing all seven base fields protects 31 points. Each fully cleared bonus
  field then banks its points too: 38 after the first, 46 after the second.
  Losing all hearts removes only the unfinished field's partial points.
- Completed bonus fields advance the local best; partial bonus progress does not.
  Choice and play screens show the protected score, the next/current field's
  reward and target total, and the current field's points at risk. Results count
  completed bonus fields only and show the actual protected final score.
- Protection applies within the current run. Server saving still happens only on
  the existing terminal/cash-out path, with no extra round write or game session.
  Version 1, API/storage, existing rankings, the 30 XP cap and five daily attempts
  remain unchanged, as do scoring units, base rounds, bonus lengths and scent replay.

## Fair retry package (2026-10-28)

- Snake enters the board after a confirmed start, then waits for a direction key,
  button or swipe. There is no automatic movement before the first input.
- An uncertain start keeps its `requestId` UUID in memory for that game. A retry
  sends the same ID so the server can return the same run without consuming another
  daily attempt. A confirmed response clears the pending UUID.
- A successful finish may return `refunded: true` and `dailyStarts`. All three result
  screens show the translated returned-attempt message and update the counter.
  The backend allows one zero-score refund per UTC start day, with no XP, items,
  achievement/quest progress or rating entry. Later zero scores use ordinary rules.
- This requires the matching bot package. Its storage is the existing
  `farm_paws_runs` table; there are no new fields or migrations. Old completed runs
  are unchanged. Training and nonzero-score refunds are outside this package.

Focused checks from the repository root:

```sh
node --experimental-strip-types --test farm-paws/tests/api.test.mjs farm-paws/tests/snakeState.test.mjs
node node_modules/typescript/bin/tsc --noEmit --project farm-paws/tsconfig.json
node node_modules/vite/bin/vite.js build farm-paws --base=./ --outDir ../public/farm-paws --emptyOutDir
```

API tests keep their Vite cache under the checkout's `.tmp/`, allowing isolated
worktrees to share installed dependencies without rewriting another checkout's cache.
Local headless Chrome verified waiting, a safe left start, swipe start, refund text
and the refreshed counter. This does not establish native Telegram phone behavior.

## Controls correction (2026-10-29)

- Tetris ties held-button repetition to its owning pointer. Releasing a second
  finger after rotation no longer stops movement; releasing the owner, pausing,
  backgrounding or leaving the game still stops repetition.
- Memory-game flashes and gaps count only visible time. Visibility/page lifecycle
  events suspend the current delay and resume its remainder within the same run.
  Leaving the screen cancels the pending delay and removes its listeners.
- Memory-game rendering restores focus to the selected cell while input remains
  enabled, preserving keyboard Tab/Space navigation after each answer.
- No backend, attempt limit, rewards, persistent storage or translation changes.

Three focused browser regressions use mobile touch emulation, trusted Chrome
multi-touch events and controlled timers. Telegram start/finish APIs are mocked;
they do not spend player attempts. Install Playwright for these optional tests or
set `FARM_PAWS_PLAYWRIGHT_PATH` to an existing Playwright package directory. Chrome
must be installed. The default test run closes its own browser and local Vite server:

```sh
node --experimental-strip-types --test farm-paws/tests/browser/controls.test.mjs
```

Set `FARM_PAWS_BROWSER_URL` to verify a deployed client using the same regressions.
Background tests exercise visibility/lifecycle handling in Chrome; native Telegram
background behavior on iOS and Android still requires a phone check.
