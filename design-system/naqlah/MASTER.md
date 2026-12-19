# Naqlah workspace design

Task: make the whole board, current task, feedback and primary controls available on entry. This is an Arabic chess application, not a marketing page. Preserve existing learning and offline functions.

## Selected direction: Studio

Studio is the main interface at `/`, with the shared light system defined in `src/ui/versions.css`. Use pale neutral #f4f5f7, white surfaces, blue #2458b9 actions, dark #192638 text, and #526176 secondary text. Desktop navigation is horizontal; mobile keeps the existing bottom destinations. Retain Noto Sans Arabic, the shared board settings and assets, viewport fitting, and all existing product functions. Comparison controls appear only at `/v1`, `/v2`, and `/v3`; the main route has its normal title and indexing behavior. See `pages/ui-versions.md` for the comparison systems. The default chessboard uses cream #eeeed2 and green #769656 squares, yellow last-move highlights, and the existing classic pieces. The Studio lobby preview matches it. Migrate the previous blue default once using appearanceVersion 2; retain all other settings and future explicit blue choices. Blue, wood and slate remain optional local preferences. These selected rules supersede the earlier graphite navigation and surface choices below.

## Earlier graphite direction

Compact graphite workspaces, olive accent and original Naqlah classic chess assets. Density 8, motion 2, variance 3. Keep the self-hosted Noto Sans Arabic face: its Arabic coverage and offline availability are essential. Use weight and grouping rather than oversized titles.

- Board: cream #eeeed2 and green #769656, yellow last-move squares, charcoal and ivory original Staunton SVG pieces with restrained side shading, consistent stepped bases and distinct silhouettes. Full-square image sizing reserves the padding inside each SVG. Keep keyboard focus distinct from piece selection. All modes share the same assets and board tokens.
- Base backgrounds: #181818, #1f1f1f, #272727. Text #f3f3ed, secondary #b9bab2. Accent #c2e88b with dark foreground.
- Body 16/24, compact labels 14/20, page titles 24/32, panel titles 18/28. No letter spacing on connected Arabic script.
- Spacing 4, 8, 12, 16, 24, 32px. Controls at least 44px. Panel radius 12px, control radius 8px, chessboard radius 4px.
- Entry: Play opens a centered mode chooser; a stored game has an explicit resume action. A running match uses #play/game for reload and history, while #play and the main Play navigation open the chooser.
- Online invitations, matchmaking and tournament games use the main Play workspace at #play/online/:id, never a modal or a second local board behind it. Keep both clocks and draw/resign actions next to the full board. Captures sit in the player rows; game details sit beside the board on desktop and below it on phones. Short landscape screens place player rows and actions in a strip beside the board. Persist the room URL for both players and restore it on reload without replacing a saved local match.
- Desktop: center the main content inside the space beside the rail, cap its width at 1360px, and keep the board and companion panel adjacent as one centered group. Center setup forms at 720px. Use a compact navigation rail, 52px top toolbar, board and bounded companion panel. Let available width and height determine the board size. No promotional banner above an active board.
- Every board shows all eight ranks on entry, with its main actions immediately below. Lists and secondary evidence scroll within clearly bounded panels when necessary. Never hide overflow to make a layout test pass.
- Mobile: board and immediate controls first, then the current coaching/task panel. Secondary modes and long libraries use direct section navigation. Keep the five existing bottom destinations and respect safe areas.
- Learning: explicit destinations for coaching, today's plan, lessons, assessments and other drills. Progress: summary first, then tests, highlights and activity. Main actions belong at the start of their own view.
- Keep errors, timeout, current threat and required next action adjacent to the board. Preserve every existing route and saved-data format.

Puzzle levels use compact paths of 20, 30, 40, 50, 60 and 70 puzzles. Keep solved and attempted legacy positions in the reduced paths first, preserve all schedule IDs and backups, and leave the complete catalog available to Puzzle Rush.

## Interaction

Apply apple-design's predictability and instant press feedback. No new gesture or spring dependency is needed for this task. Functional floating toolbars may use a single translucent material; support reduced transparency, increased contrast and reduced motion with solid/static equivalents. Do not obscure keyboard focus with fixed navigation. Use a consistent focus ring and explicit accessible control labels.

The skill database's generic marketing pattern and non-Arabic font suggestions did not fit this application and were not adopted. Product layout is grounded in the user's screenshots; focus visibility guidance was verified through the UI/UX skill's accessibility results.

## Verification

Measure board and action bounds at 1366×768, 1440×900, 1920×1080, 1024×768, 390×844 and 320×667. Check fresh entry, a saved Coach Mode match, intervention and long comment states, openings, exercises and assessments. Exercise each section navigation, keyboard focus and reduced-motion state. Preserve offline web and identical Android bundles.

## Board interaction, version 0.11

- Classify taught opening continuations as Book, using a brown book icon on the piece, card and history. Match position and legal move against the local lesson book, including side and castling/en-passant rights, within the first 20 moves. Never infer Book from move number alone or suppress an engine inaccuracy or worse; preserve stored engine grades and analysis.
- In Coach mode and explicit review, show the shared move classification as a small circular symbol at the top-right of the moved piece: ★ Best, ✓ Good, ?! Inaccuracy, ? Mistake, ?? Blunder and evidence-backed !! Brilliant. Keep it attached to the reviewed move through one opponent reply only while the piece remains on its destination. Hide marks during ordinary live bot play, before the reviewed move, and while exploring another position. Marks must not intercept pointer input or duplicate the Brilliant celebration symbol.

- Preserve the original classic set as default. Offer an original simplified SVG set, and green, wood and slate palettes. Coordinates, legal move indicators, sound, movement speed and premoves are local, shared settings. Sound starts off; respect reduced motion.
- Mouse right drag draws arrows, right click marks a square, Escape clears annotations. Drawing is unavailable on phones and coarse pointers; no mobile drawing button. Coach evidence arrows remain available in training.
- Use Pointer Events for touch/mouse drag with a movement threshold, pointer capture, cancellation and tap/keyboard alternatives. Animate only one legal position transition, including the rook when castling.
- Show captured pieces from actual PGN captures. Compute material balance from the displayed board, including promotions. Reserve compact rows so the board never jumps after a capture.
- Coach overlays describe replayable legal moves or capture threats. A fork is drawn on the resulting position. Reveal alternative-move diagrams explicitly. No analysis or sandbox in a live human game.
- Sandbox roots are snapshots; playing either side or requesting Stockfish changes only the branch. Close returns to the original position. Opening a branch during a local training match counts as assistance and pauses its decision clock.
- One optional premove per player against bots or online. Queue geometric intent during the opponent turn, revalidate against the next legal position and submit once. Cancel on illegal moves, unrelated position changes, game/room changes, orientation changes or disabling premoves.
