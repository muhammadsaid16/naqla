# UI comparison routes

Studio was selected as the main interface at `/`. `/v2` is its comparison alias; Focus and Club remain available at `/v1` and `/v3`. The main interface hides the comparison controls. Hash destinations, storage formats, engine, game state, and all product functions are shared. The comparison control switches paths using the History API without remounting the application; browser Back/Forward restores the corresponding version.

The UI/UX search matched Minimalism & Swiss Style, including clear hierarchy, keyboard focus, contrast, and restrained feedback. Its generic marketing layout and Latin font pairing do not fit this Arabic workspace and were not adopted. Keep the existing offline Noto Sans Arabic font and shared chess assets. Apple Design informs immediate press feedback, spatial consistency, purposeful materials, and accessibility preferences. No new animation library is needed.

## V1 Focus

Graphite with olive accents, an 88px icon rail, a wide playing desk, and a compact card grid. Coach is the primary action. Compact hierarchy prioritizes the current position and its controls. Uses the existing dark board aesthetic.

## V2 Studio

Pale neutral background, white surfaces, blue actions, and a horizontal navigation capsule on desktop. Centered mode tiles, a light elevated workspace, and rounded containment create a calm studio. Secondary text, move grades, dialogs, errors, forms, and training surfaces must remain legible independently of the dark interface.

## V3 Club

Warm graphite, amber, a full labeled sidebar, and a two-column club directory. An editorial introduction sits beside numbered mode cards. Tighter corners and quieter elevation distinguish it from Studio and Focus.

## Shared behavior

- Every mode card invokes the existing product action; previews are labeled illustrations of a legal opening position.
- Do not fabricate user statistics or progress. No external font or illustration fetches.
- Design selection lives in the URL and does not change a saved game or settings. Preserve the selected hash destination and query string when switching.
- Only explicit comparison paths are marked noindex. The main Studio interface keeps the normal page title and indexing behavior. The switcher’s main-site link returns to `/` without losing the current game.
- App navigation stays available on mobile; the board uses the existing viewport fitter. All eight ranks and immediate controls should fit on entry.
- Reduced motion removes press transforms. Reduced transparency and increased contrast use solid navigation surfaces.
- Exact route rewrites cover Vercel, Worker assets and prepared offline navigation, including direct reloads.
