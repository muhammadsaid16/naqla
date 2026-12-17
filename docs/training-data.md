# Training library sources and contracts

`src/data/training-sources.json` records source URLs, retrieval time, exact byte ranges, SHA-256 hashes, filters and exclusions. `scripts/import-training-data.mjs <directory>` imports the supplied raw puzzle JSON and cleaned broadcast JSON formats, legally replays every move, rejects old assessment/reference overlaps, normalizes post-setup positions and generates a position index. It is a maintenance command, not required for normal builds.

## Puzzles

2,400 records sampled from the official Lichess puzzle CSV (`https://database.lichess.org/lichess_db_puzzle.csv.zst`), CC0-1.0. Exactly 400 in each source-rating band: <800, 800–1199, 1200–1599, 1600–1999, 2000–2399, >=2400. Only a 2 MiB prefix of the compressed source was streamed; this is a stratified selection, not a random or representative sample. Source rating deviation <=100, popularity >=70, at least 100 plays, solution <=11 plies. All old curated/advanced reference IDs and original/post-setup FENs excluded. The first source move is the opponent's setup move and is applied before presenting the puzzle.

Rush and Battle require all solver moves from the recorded solution, automatically applying its opponent replies. Any legal immediate checkmate is also accepted. Other equivalent alternatives are discussed in the post-round local Stockfish review. Source puzzle ratings are not user Elo. Full solutions are public training content; friendly battles are not an anti-cheat or rated competition system.

## Games and opening index

173 complete games retained from Lichess official broadcast archives for March and April 2020. Both source player ratings >=2200; completed standard games only; duplicate or illegal games rejected. Corpus includes Women's Grand Prix, Eliteserien, Magnus Carlsen Invitational and online blitz games. **Do not describe all games as classical or their aggregates as global opening statistics.**

Attribution: Lichess official broadcasts, https://database.lichess.org/#broadcasts. The filtered game corpus and its derived index remain **CC BY-SA 4.0**, https://creativecommons.org/licenses/by-sa/4.0/. Changes: source filtering, comments/annotations/variations removed, factual header selection, legal mainline conversion to UCI, first-occurrence position aggregation through the first 40 plies per game. Each game's result counts once at each position; repeated occurrences in the same game are ignored. Public source/license notices appear in the explorer and licenses page. This data license is distinct from the CC0 puzzle dataset and software dependencies.

The position index is generated ahead of time so opening a tree does not replay thousands of moves on a phone. Full games retain all mainline moves for replay and PGN export.

## Optional live source

Opting into the masters source requests `https://explorer.lichess.ovh/masters?play=<UCI,...>&moves=20&topGames=8`; game PGNs use `/masters/pgn/<id>`. Abort stale navigation requests; debounce position changes; cache 40 positions and 10 PGNs; respect 429 with a one-minute cooldown. Live counts and local corpus counts are shown separately. Cached positions remain usable offline; a new, uncached position needs connectivity. Live masters responses are not bundled or redistributed as part of the app.

## Progress and service

`rushRuns` and `visionRuns` are optional additions to progress format v1, capped at 30 each. Old backups default to empty histories. Rush failures/skips enter the bounded puzzle review library and coach queue; speed successes and vision scores do not inflate chess mastery. Running solo rushes are drafts with an absolute deadline; unfinished drafts are not observations. Timers continue across hidden tabs, reloads and connectivity loss.

Battle uses the existing anonymous online identity, not a user account. `puzzle_battles` stores participants, the shared queue, server deadlines, verified moves and per-player revisions. Creating this table is idempotent for fresh databases and existing hosted installations. Compare-and-swap retries preserve simultaneous opponent updates. Answers and own attempts are returned after the round; client-submitted score/time is ignored. Results are kept locally after completion; no cross-device progress synchronization is introduced.

## Difficulty levels

The six existing source-rating bands are exposed as six open levels, each with 400 puzzles. Untimed practice checks every published solver move and accepts immediate legal mate alternatives. Hints, reveals and first failures create a single assisted/failed review observation; completing the same attempt later cannot overwrite it as an independent success. Per-level counters count distinct schedules with independent successes, not repeated attempts. Records use `level-<source-id>` and existing progress format v1. At most 150 review positions are retained, while schedules allow up to 5,000 entries so all 2,400 library positions plus existing exercises fit in backups. Fixed-level Rush queues stay within their selected band and save an optional `level` field; older runs without it remain mixed. Battle queues remain shared and mixed.
