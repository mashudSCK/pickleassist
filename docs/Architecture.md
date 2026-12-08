# Architecture and design

PickleAssist uses static HTML, CSS, browser ES modules, and no production dependencies. Hash navigation keeps the app usable under a static host and compatible with browser Back. The view layer escapes names and other user data before interpolating markup. The scoring core has no DOM or network dependencies.

- `js/core.js` constructs the draw, validates identities and state, applies match events, derives service positions, and controls advancement. A game stores its initial setup, accepted events, and undo/redo history. Replaying events reconstructs the game.
- `js/app.js` connects forms, route changes, match actions, dialogs, optional browser features, and save feedback. `js/views.js` renders the screens and service-position SVG. Official and practice matches have distinct IDs.
- `js/storage.js` uses a versioned IndexedDB store. A revision-checked transaction writes score events, match outcomes, bracket progress, and court state together. Practice and tournament snapshots remain separate properties of the same record. BroadcastChannel refreshes other tabs when available. A stale writer receives a conflict and reloads the last saved state.
- `sw.js` installs the complete app shell atomically and responds from its scoped cache. The release build versions that cache by the actual shipping bytes. A manifest and three raster icons support installation.

## Courtside interface

Dark is the default. Light and Outdoor provide high-contrast alternatives. The app uses system fonts, tabular score digits, and labelled service states. The service diagram shows both teams' designated positions and the direction of the serve. On small phones the scoring controls appear before optional notes. The tree bracket scrolls horizontally and supports pinch-to-zoom and zoom buttons. The round list provides a compact alternative.

## Scope

One record is authoritative on one browser profile. Updates within that profile are transactional. Moving records between devices is done using JSON export and restore. The initial application has no backend, user accounts, analytics, external fonts, or hosted runtime dependencies.
