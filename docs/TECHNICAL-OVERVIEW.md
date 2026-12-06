# Technical Overview

## Stack and project layout

- React renders the single-page game interface and status panels.
- Phaser renders one isometric world canvas in `src/game/WorldScene.js`.
- Vite builds the static application and resolves worker, WASM, and imported assets.
- CodeMirror is imported when the SQL editor is first requested.
- `sql.js` runs SQLite in a module Web Worker; `node-sql-parser` validates player statements.
- IndexedDB stores the active save and life archives.

Key modules:

- `src/App.jsx` — UI, SQL submission, save lifecycle, archive UI, and Phaser mount.
- `src/database/queryEngine.js` — SQL syntax/policy checks and read-only public query execution.
- `src/database/actionProcessor.js` — validates state-changing player actions.
- `src/database/sqlWorker.js` — worker-owned databases and request handling.
- `src/database/schema.sql` and `src/database/publicSchema.sql` — protected and queryable schemas.
- `src/database/initialize.js` — SQL.js setup, schemas, projections, and seed data.
- `src/systems/sqlWorkerClient.js` — worker initialization, deadlines, replacement, and message correlation.
- `src/systems/saveDatabase.js` and `src/systems/saveSystem.js` — IndexedDB database and active-save validation/migration.
- `src/systems/archiveSystem.js` — versioned life archives and confirmed deletion.
- `src/database/balanceConfig.js` — shared gameplay tuning values.
- `tests/` and `tests/e2e/` — unit/integration and Playwright acceptance suites.

## SQL execution boundary

The browser UI sends SQL to a module Worker. The Worker initializes separate private and public SQLite databases. Read-only `SELECT` statements run against the public projection with SQLite query-only enabled. The protected database holds player state and action histories; it is not exposed as a player query surface.

State changes are submitted as the single supported `INSERT INTO player_actions` action-request form. The parser limits accepted SQL and the action processor validates targets, location, schedules, inventory, time, money, and other requirements before committing protected changes in a transaction. The acknowledged state is returned to React and updates the existing Phaser scene. Invalid statements report an understandable error and do not intentionally apply partial state.

SQL parsing/execution has a 1.5-second request deadline; initialization has a separate 15-second deadline. A timed-out Worker is terminated and the next request can initialize a fresh Worker from the last acknowledged game state. These are client-side gameplay controls, not security boundaries against the browser owner.

## Assets and loading

Vite emits JavaScript/CSS assets under `dist/assets`. The SQL Worker is bundled as a module and created with a Vite-resolved `new URL(..., import.meta.url)` reference. The `sql.js` WASM file is imported using Vite's `?url` asset handling so deployment base paths are included.

Phaser is dynamically imported by the application when its visible world mount initializes; it creates one game/canvas for the mounted application and is destroyed on unmount. The editor is dynamically imported on demand. SQL parsing and SQLite initialization remain in the Worker and are deferred until SQL is first run. There is no custom manual-chunk configuration that can split Worker dependencies from their entry.

Vite defaults to no production source maps. The static build does not require a backend, hosted database, login, or external API for core gameplay. The current CSS requests optional web fonts from Google Fonts; if those requests are unavailable, system fallback fonts remain available. No game audio or separate sprite downloads are required by the current Phaser scene.

## Local persistence

IndexedDB database `sql-barangay-saves` contains the `saves` and `history` stores. The active save uses a fixed local key; the save format has its own migration version, independent from the display/package version. Successful actions are automatically saved; damaged or unsupported saves are kept rather than silently replaced. Archives are read-only unless explicitly deleted. There is no save export/import or synchronization.

IndexedDB is scoped by browser origin, and the data is editable by the owner through developer tools. Hosting under a different origin does not transfer existing saves. There is no server-side authority, account, anti-tamper guarantee, or protected secret storage.

## Static hosting

GitHub Pages is the prepared static target. `GITHUB_PAGES=true` sets Vite's base path to `/mygeme/`; the Pages workflow is manually triggered and builds the commit SHA into the footer. The application has no client-side routes, so direct refresh is only needed at the site root and no SPA fallback is configured. The Pages source must be set to **GitHub Actions** before running the workflow.

For local development use `npm install` and `npm run dev`. Run unit/integration checks with `npm test`; run the cross-browser production-preview acceptance suite with `npm run test:e2e`. Build with `npm run build` and inspect the output in `dist`. See the README for root-path and GitHub Pages-path preview commands.
