# SQL Barangay: Life by Query

A browser-based, single-player barangay life simulation. SQL is the gameplay control surface: use the terminal to discover records, travel, talk, choose dialogue, accept a quest, and investigate clues.

## Run locally

```sh
npm install
npm run dev
```

Run the application tests with:

```sh
npm test
```

Create a production build with `npm run build`.

## Play

The map is for exploring visually; buildings and residents are not gameplay buttons. Hover over residents for a name and occupation, then use SQL to interact. The editor supports SQL syntax highlighting, query history, example queries, and Ctrl+Enter (Cmd+Enter on macOS).

Start with public data:

```sql
SELECT id, name, location_type
FROM locations;
```

```sql
SELECT id, name, occupation
FROM residents
WHERE location_id = 2;
```

Supported gameplay actions use one literal action request:

```sql
INSERT INTO player_actions (action_type, target_id)
VALUES ('TRAVEL', 2);
```

```sql
INSERT INTO player_actions (action_type, target_id)
VALUES ('TALK', 1);
```

```sql
INSERT INTO player_actions (action_type, target_id)
VALUES ('ACCEPT_QUEST', 1);
```

Other supported action types are `DIALOGUE` and `INVESTIGATE`. Dialogue options are queryable after speaking to a resident and meeting that option's quest conditions:

```sql
SELECT id, prompt
FROM dialogue_options
WHERE resident_id = 1;
```

Investigation targets become queryable when the relevant clue is discovered at its location:

```sql
SELECT id, name, location_id, description
FROM clues;
```

The initial world has five connected locations: Player's House (`1`), Sari-Sari Store (`2`), Barangay Hall (`3`), School (`4`), and Barangay Plaza (`5`). Five original residents have distinct occupations and personalities. The introductory quest, **The Missing Package**, requires accepting Aling Maria's request, using her dialogue clue, investigating the receipt, asking Jun about the route, and finding the package at school. Completion awards ₱100.

## Discovery and query limits

The public query database is a trusted projection, not a copy of the protected game database. At a fresh start, it contains the world map, connections, quest summary, and a single safe `player_status` row (health, hunger, energy, money, location, day, time, and weather). Residents are exposed only at the current location. Dialogue choices require an active conversation and quest prerequisites; objectives are revealed progressively after quest acceptance; clues appear only after reaching their discovery point. `conversation_history` contains only conversations the player has already had.

Player SQL is read-only and limited to one statement, 2,048 characters, 128 AST nodes / 12 levels of nesting, 20 result columns, 200 rows, and 64 KiB of returned data. Recursive CTEs and unapproved SQL functions are rejected. The only state-changing statement is the validated `player_actions` form. SQL parsing, validation, and SQLite execution run in a Web Worker; a 1.5-second execution deadline terminates the worker, and the next query recreates it from the last acknowledged game state. Worker initialization has a separate 15-second deadline. These limits protect normal gameplay execution, not a hostile owner of the browser.

## SQL and game-state boundary

The SQL parser accepts one statement at a time. `SELECT` queries execute against a separate SQLite database with `query_only` enabled. Both databases are owned by the SQL worker; protected player state, discoveries, conversations, quest completion, inventory, and action history cannot be queried or modified through the SQL terminal. After a validated action is committed in the worker, its response updates React and Phaser. If the worker is terminated before acknowledging an action, that worker's in-memory database is discarded and the saved game is unchanged.

State changes must use the exact `INSERT INTO player_actions (action_type, target_id) VALUES ('ACTION', id)` shape. The action processor checks target types, connectivity, resident location, dialogue context, quest order, and character status before applying changes in a protected SQLite transaction. Quest progress is monotonic, and duplicate clues cannot replay rewards. Invalid actions do not update the game state or consume time.

This is a client-only single-player prototype, not a tamper-proof service: a user with browser developer tools can inspect or alter local JavaScript and IndexedDB data. The SQL terminal boundary protects ordinary in-game queries, not a hostile owner of the browser.

## Save data

The active life is automatically saved in IndexedDB after successful state changes. Save records carry a format version; valid legacy records are migrated, while damaged or newer unsupported records are preserved and not overwritten. Continue Game is automatic on reload. **Save** writes immediately; **New Life** archives the current life and starts over. Archives use a separate API/store module and carry an archive format version; legacy archives remain readable. The history panel inspects archived status and completed objectives without loading that state into the active character. Deletion requires confirmation. Restoring an archived life and selectable save slots are not implemented.

## Phase 1.6 performance results

The production entry is 238.33 kB minified (79.20 kB gzip), with 15.05 kB of CSS. The previous build emitted 2,191.30 kB and 2,618.60 kB JavaScript chunks (4,809.90 kB total); the optimized build keeps the application entry small and defers the larger systems. The total new JavaScript is 4,871.22 kB because the worker and lazy chunks add a small amount of wrapper/shared code; this phase optimizes initial loading and UI responsiveness rather than claiming a reduction in total downloaded code.

| Production chunk | Minified size | Loading boundary |
|---|---:|---|
| Application entry | 238.33 kB | Initial page |
| SQL worker runtime | 84.32 kB | First SQL query |
| SQL parser dependency | 2,618.54 kB | Worker initialization |
| Phaser world | 1,488.14 kB | After initial render |
| CodeMirror editor | 441.89 kB | First editor focus |
| sql.js WASM | 688.28 kB | Worker initialization |

The parser and Phaser chunks remain above Vite's 500 kB warning threshold. The SQL worker deadline was verified in a browser with a deliberately blocked Worker: the request timed out, the Worker was terminated, and a replacement Worker successfully handled the next request. This verifies the termination/recovery path, not a benchmark of an unusually expensive permitted SQLite query. Browser timer throttling can delay when a deadline callback runs in a background tab.

## Project structure

- `src/database/schema.sql` — protected SQLite schema.
- `src/database/publicSchema.sql` — player-queryable schema.
- `src/database/worldData.js` — static world metadata shared without loading SQLite.
- `src/database/initialize.js` — schema initialization and seed data, used in the worker.
- `src/database/sqlWorker.js` — worker-owned databases and SQL request handling.
- `src/database/queryEngine.js` — parsed SQL policy and query execution.
- `src/database/gameState.js` — initial state without database dependencies.
- `src/database/storyData.js` — quest objectives, dialogue choices, and story text.
- `src/database/actionProcessor.js` — validated game actions and protected state updates.
- `src/game/WorldScene.js` — isometric Phaser world and hover identity.
- `src/stores/gameStore.js` — shared Zustand game state.
- `src/systems/sqlWorkerClient.js` — worker deadlines, recovery, and stale-response protection.
- `src/systems/saveSystem.js` — active-save load, validation, and persistence.
- `src/systems/archiveSystem.js` — versioned, read-only archive access and confirmed deletion.
- `src/components/SqlEditor.jsx` — on-demand CodeMirror editor.
- `tests/` — SQL boundary, quest, and IndexedDB tests.
