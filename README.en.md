<p align="center"><img src="game/assets/cover.png" alt="Four in a Row" width="720"></p>

# Four in a Row · CaYaGame

[Türkçe](README.md) · Player guide: [ABOUT.en.md](ABOUT.en.md) · [ABOUT.tr.md](ABOUT.tr.md)

A five-mode four-in-a-row game made for [game.cayadev.com](https://game.cayadev.com). Drop your disc into the upright board and connect four horizontally, vertically or diagonally. Play the computer at four levels, two players on the same device, or friends in an online room. Turkish and English. No dependencies: plain HTML, CSS and JavaScript modules.

## Modes

| Mode | To win | Special move |
| --- | --- | --- |
| Classic | four in a line | none |
| Five | five in a line on a wider board | none |
| Bomb | four in a line | bomb disc: explodes where it lands, clears the 8 slots around it, discs above slide down |
| Spin | four in a line | turn the square board 90° left or right; every disc falls again |
| Pull | four in a line | pull one of your own discs out of the bottom row; the column slides down one slot |

Every mode comes in three board sizes:

| Mode | Small | Medium | Large |
| --- | --- | --- | --- |
| Classic, Bomb, Pull | 6×5 | 7×6 | 9×7 |
| Five | 8×7 | 9×7 | 11×8 |
| Spin | 6×6 | 7×7 | 8×8 |

Bomb mode gives 1, 2 or 3 bombs by size; Spin gives 2, 2 or 3 turns. If a special move makes lines for both players at once, the game is a draw. Spin and Pull have a move limit (twice the number of slots).

## Features

- **Computer opponent, four levels (Easy, Medium, Hard, Expert):** negamax search with alpha-beta pruning, iterative deepening, a Zobrist-keyed transposition table and centre-first move ordering. Special moves (bomb, turn, pull) are part of the same search. Expert deepens until its time runs out; Easy and Medium make mistakes on purpose.
- **Online:** quick match (with players who picked the same mode), private rooms with invite links, the site's room list, rematches, series score, quick reactions, spectators, the host picking the mode and board size. If a player leaves, the game goes to the one who stayed. Host-authoritative: moves are checked by the rules engine on the host.
- **Two players on one device:** the starting colour alternates every game.
- **Visuals:** discs bouncing behind a perforated glass panel, sparks and smoke when a bomb goes off, the board turning, a glow along the winning line, confetti. All CSS and canvas, no image files.
- **Replays:** the last 12 games move by move, with play/pause and a slider.
- **Rating (Elo-like), statistics and streaks:** beating a strong opponent earns more. Games where you used a hint or undo don't count.
- **15 achievements and 3 leaderboards** (most wins, longest streak, highest rating).
- **Four themes:** Night, Neon, Wood, Sunset.
- **Sound effects** generated live with WebAudio (no audio files): landing, bounce, explosion, turning, pulling.
- **Accessibility:** shapes on discs for colour-blind players (a ring on red, a star on yellow), full keyboard play, screen reader labels, `prefers-reduced-motion` support, touch and mouse. An optional threat warning marks the column where the opponent would win next.
- **Cloud saves:** signed in with a cayadev.com account, profile and replays follow you to every device.

### Keyboard

| Key | Action |
| --- | --- |
| ← → | pick a column |
| Enter, Space, ↓ | drop the disc |
| 1-9 (0 = column 10) | drop straight into that column |
| B | ready a bomb |
| P | ready a pull |
| Q, E | turn the board left, right |
| H | hint |
| U | undo |
| Esc | cancel, close the panel |

## Adding it to the site

1. game.cayadev.com admin panel → **Add game** → repository: `CaYatur/CaYaGame-DortBagla`.
2. **Inspect:** `cayagame.json` is checked (the game is published from the `game/` folder, `root: "game"`).
3. **Import**, then play the draft with **Try**, and **Publish**.

The game id is `dort-bagla`, its address `/en/g/dort-bagla`. For later versions, raise `version` in `cayagame.json` and press **Update from GitHub** on the game page.

## Running locally

```bash
node tools/serve.js        # http://localhost:8080/game/
```

The game tries to load the CaYaGame SDK from, in order: the site's `/sdk/v1/cayagame.js`, an optional local copy at `game/vendor/cayagame.js` (not committed), and `https://game.cayadev.com/sdk/v1/cayagame.js`. Off the site, the SDK switches to its standalone mode: a guest player, local saves and a test room shared between tabs of the same browser (open the game in two tabs to try online play). If none loads, the game falls back to its own small offline mode; add `?sdk=offline` to force it. Add `?lang=en` to try another language.

## Tests

```bash
npm test                   # Node 22+, no dependencies
npm run validate           # cayagame.json check
```

- Rules engine: wins, draws, bombs, turning, pulling, move limits, replays.
- AI: the search's own move applier is compared with the rules engine in every mode and size; winning, blocking, forks, winning with a bomb, Expert beating Easy in every mode, the time limit.
- Online match logic, profile/rating/achievements and `cayagame.json`.
- Browserless UI tests: the game opens in a small fake DOM; games are played from the menu, and special moves, keyboard, replays and panels are tried. A second test checks the timing with animations on.
- Room test with the real SDK: two SDK instances join the same room in standalone mode and play a Bomb game, a rematch and a mode change. Set the SDK path with `CAYAGAME_SDK`, or a `GameCaYaDev-System` clone next to this repository is used; otherwise the test is skipped.
- `tools/validate.js` runs game.cayadev.com's own validator (`GAMECAYADEV_DIR` or the clone next to this repository) the way an import does; without it, only the game's own checks run.

## Images

The icon, cover, default avatar and achievement icons are drawn in code by `tools/make-images.py` (needs Pillow, uses no fonts):

```bash
python3 tools/make-images.py
```

## License

MIT, see [LICENSE](LICENSE). The Geist font is by Vercel and licensed under the SIL Open Font License 1.1 (`game/assets/fonts/OFL-Geist.txt`).
