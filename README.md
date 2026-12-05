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

## Dynamic world

The saved in-game clock determines the world period: Morning (5:00 AM–11:59 AM), Afternoon (12:00 PM–4:59 PM), Evening (5:00 PM–8:59 PM), and Night (9:00 PM–4:59 AM). Time and day continue to use the existing game clock and persist with the save. Residents move to deterministic period-based locations; their current activity and availability are visible, but future schedule entries are not queryable.

Inspect the current world through read-only SQL:

```sql
SELECT day, time_text, period
FROM world_clock;
```

```sql
SELECT resident_id, name, location_name, activity, is_available
FROM resident_status
ORDER BY resident_id;
```

```sql
SELECT business_name, operating_hours, status
FROM business_status
ORDER BY location_id;
```

Businesses publish and enforce their hours: the Sari-Sari Store (5:00 AM–9:00 PM), Public Market (5:00 AM–5:00 PM), Carinderia (6:00–9:00 AM, 11:00 AM–2:00 PM, and 5:00–9:00 PM), Rice Farm (6:00 AM–6:00 PM), Transport Terminal (5:00 AM–9:00 PM), Health Center (8:00 AM–5:00 PM), Internet Café (9:00 AM–9:00 PM), and Boarding House (open 24 hours). Buying, selling, treatment, and work require the corresponding business to be open; a work session must fit entirely within both the job shift and workplace hours. TALK also checks the resident's current scheduled location and availability.

Weather is deterministic and follows the in-game clock in six-hour intervals. Day 1 is stormy from midnight to 5:59 AM, sunny from 6:00 AM to 11:59 AM, cloudy from noon to 5:59 PM, and rainy from 6:00 PM onward; the four-condition sequence rotates by one condition each new day. It is saved with the game and is also derived from the saved day and time. Rain and storms pause Rice Farm field work only; covered Carinderia and Health Center activities remain weather-available, and weather never causes health damage.

Inspect the current weather and its activity effects with read-only SQL:

```sql
SELECT weather_id, display_name, description, next_change_day, next_change_minutes
FROM weather_status;
```

```sql
SELECT action_type, location_name, activity, weather_available, reason
FROM weather_activity_status
ORDER BY location_id;
```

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

Other supported action types are `DIALOGUE`, `INVESTIGATE`, `BUY_ITEM`, and `SELL_ITEM`. Store purchases and sales accept one item per action, and require the player to be at location 2:

```sql
SELECT product_id, product_name, price, stock
FROM shop_inventory;
```

```sql
SELECT item_name, quantity
FROM inventory;
```

```sql
INSERT INTO player_actions (action_type, target_id)
VALUES ('BUY_ITEM', 1);
```

```sql
INSERT INTO player_actions (action_type, target_id)
VALUES ('SELL_ITEM', 1);
```

Aling Maria's five products have fixed whole-peso prices. She buys back store products at 50% of their listed price, rounded down to the nearest peso. A successful sale returns stock to the store. Product prices, transaction histories, and the underlying inventory and money tables remain protected; the public `shop_inventory` and `inventory` tables are read-only projections. Failed or out-of-store transactions do not change game state. The store panel is informational, and SQL remains the only way to trade.

## Employment and income

Inspect the public job board with:

```sql
SELECT job_id, job_name, location_name, wage_per_session
FROM available_jobs
ORDER BY job_id;
```

Accept, work, or leave through validated SQL actions. Replace the target ID with the job ID shown in `available_jobs`; accepting and working require the assigned workplace:

```sql
INSERT INTO player_actions (action_type, target_id)
VALUES ('ACCEPT_JOB', 1);
```

```sql
INSERT INTO player_actions (action_type, target_id)
VALUES ('WORK', 1);
```

```sql
INSERT INTO player_actions (action_type, target_id)
VALUES ('LEAVE_JOB', 1);
```

The four initial roles are Market Helper (Public Market, ₱120), Carinderia Assistant (Carinderia, ₱100), Farm Worker (Rice Farm, ₱150), and Tricycle Assistant (Transport Terminal, ₱100). One work action completes a 120-minute session, costs 20 energy, advances hunger with time, and pays the fixed wage once. Sessions must start and finish within the 6:00 AM–6:00 PM shift, require at least 20 energy, and are limited to four per day. Only one job may be active at a time; leaving preserves employment and work history. The `available_jobs` table is informational and read-only; wages, requirements, contracts, sessions, and payments are stored in protected tables.

## Survival, food, and sleep

Hunger rises by 6 points per in-game hour as time advances, up to 100. Severe hunger (90+) causes 5 health damage every two hours; severe exhaustion (energy 5 or below) causes 2 health damage every two hours. Both effects are deterministic and gradual. Investigation requires at least 10 energy and work requires the job's 20-energy minimum. Warnings appear in Character Status before conditions become critical.

Food effects are public information; player inventory and consumption history remain protected. Buy food at the sari-sari store, then eat owned food through SQL. The original two-column, one-item action remains supported:

```sql
SELECT product_id, product_name, hunger_restore
FROM food_items;
```

```sql
INSERT INTO player_actions (action_type, target_id, quantity)
VALUES ('EAT_ITEM', 4, 2);
```

Quantity is optional, must be a positive whole number, and is capped at 10 per action; inventory must contain the requested quantity. Bread restores 24 hunger per unit, Instant Noodles 30, Canned Sardines 40, and Rice (1 kg) 55. Eating takes five in-game minutes per unit and cannot lower hunger below zero.

Sleep is allowed at configured rest locations only. Home (`location_id = 1`) is free; the Boarding House (`location_id = 15`) costs ₱30 per sleep. The public `rest_locations` table describes the rule:

```sql
SELECT location_id, location_name, rest_type, cost_pesos
FROM rest_locations;
```

```sql
INSERT INTO player_actions (action_type, target_id)
VALUES ('SLEEP', 1);
```

At the Boarding House:

```sql
INSERT INTO player_actions (action_type, target_id)
VALUES ('SLEEP', 15);
```

Sleep lasts eight in-game hours, restores energy, and increases hunger with time. It restores 5 health only when hunger is below 80 afterward. While ill, sleep restores energy to at most 80 if the illness remains active; illness that naturally resolves during sleep no longer limits recovery. Consumption and completed sleep sessions are recorded in protected histories and preserved in saves and archives.

After four continuous in-game hours at energy 5 or below, the character develops a mild exhaustion fever lasting 12 in-game hours. It adds energy costs to activities and limits recovery while active; time, rest, or treatment can resolve it. The illness and its remaining duration are shown in Character Status and in the public `player_status` projection.

The Barangay Health Center is location `10`, connected to the Barangay Hall and Transport Terminal. Nurse Liza (resident `6`) explains services. Inspect the read-only treatment board, then request care while physically at the center:

```sql
SELECT treatment_id, treatment_name, cost_pesos, description
FROM available_treatments;
```

```sql
INSERT INTO player_actions (action_type, target_id)
VALUES ('MEDICAL_TREATMENT', 1);
```

The fixed treatment costs ₱55, restores up to 30 health and 35 energy, and clears an active illness. A healthy character cannot buy unnecessary treatment; insufficient money or a remote location leaves the state unchanged. Protected treatment history records successful care. Illness itself does not cause arbitrary health loss or death.

When survival consequences reduce health to zero, the exact completed life is archived and the active save is cleared in one IndexedDB transaction. A fresh character starts with the normal initial money, inventory, illness-free status, and no treatment or employment history; previous archives remain read-only and intact. There is no random death or illness system.

Dialogue options are queryable after speaking to a resident and meeting that option's quest conditions:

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

The barangay has fifteen connected locations: Player's House (`1`), Sari-Sari Store (`2`), Barangay Hall (`3`), School (`4`), Barangay Plaza (`5`), Public Market (`6`), Carinderia (`7`), Rice Farm (`8`), Transport Terminal (`9`), Barangay Health Center (`10`), Riverside (`11`), Church (`12`), Residential Area (`13`), Internet Café (`14`), and Boarding House (`15`). Eighteen residents have distinct occupations, personalities, deterministic daily schedules, and resident-owned dialogue options. The Boarding House is an approved paid rest location; other new venues currently support their residents' TALK interactions only. The introductory quest, **The Missing Package**, remains unchanged: accept Aling Maria's request, use her dialogue clue, investigate the receipt, ask Jun about the route, and find the package at school. Completion awards ₱100.

## Discovery and query limits

The public query database is a trusted projection, not a copy of the protected game database. At a fresh start, it contains the world map, connections, quest summary, a single safe `player_status` row (health, hunger, energy, money, location, day, time, weather, and current illness), the current `world_clock`, current `weather_status` and `weather_activity_status`, current resident locations and activity in `resident_status`, current operating status in `business_status`, the store catalog and stock, the player's item quantities, read-only `available_jobs` and `available_treatments` boards, and the configured `rest_locations`. The detailed `residents` table remains scoped to the current location; `resident_status` exposes only public identities and current presence, not future schedules, private dialogue, or story secrets. Dialogue choices require an active conversation and quest prerequisites; objectives are revealed progressively after quest acceptance; clues appear only after reaching their discovery point; `conversation_history` contains only conversations the player has already had.

Player SQL is read-only and limited to one statement, 2,048 characters, 128 AST nodes / 12 levels of nesting, 20 result columns, 200 rows, and 64 KiB of returned data. Recursive CTEs and unapproved SQL functions are rejected. The only state-changing statement is the validated `player_actions` form. SQL parsing, validation, and SQLite execution run in a Web Worker; a 1.5-second execution deadline terminates the worker, and the next query recreates it from the last acknowledged game state. Worker initialization has a separate 15-second deadline. These limits protect normal gameplay execution, not a hostile owner of the browser.

## SQL and game-state boundary

The SQL parser accepts one statement at a time. `SELECT` queries execute against a separate SQLite database with `query_only` enabled. Both databases are owned by the SQL worker; protected player state, discoveries, conversations, quest completion, inventory, and action history cannot be queried or modified through the SQL terminal. After a validated action is committed in the worker, its response updates React and Phaser. If the worker is terminated before acknowledging an action, that worker's in-memory database is discarded and the saved game is unchanged.

State changes use `INSERT INTO player_actions (action_type, target_id) VALUES ('ACTION', id)`; `EAT_ITEM` also accepts an optional `quantity` column. The action processor checks target types, connectivity, scheduled resident location and availability, dialogue context, quest order, store and health-center locations and hours, product stock, available money, owned food, medical eligibility, job location, full-session work hours, energy, and daily session limits before applying changes in a protected SQLite transaction. Wage payments are keyed to completed work sessions; quest progress is monotonic, and duplicate clues cannot replay rewards. Invalid actions do not update the game state or consume time.

This is a client-only single-player prototype, not a tamper-proof service: a user with browser developer tools can inspect or alter local JavaScript and IndexedDB data. The SQL terminal boundary protects ordinary in-game queries, not a hostile owner of the browser. The underlying protected inventory, fixed product data, store stock, transaction history, and player money cannot be read or changed through player SQL; `inventory` is a read-only projection of item names and quantities.

## Save data

The active life is automatically saved in IndexedDB after successful state changes. Save format version 6 records survival timers, illness and duration, food consumption quantities, sleep and treatment histories, store stock and transactions, employment history, work sessions, wages, money, and inventory; valid version 1–5 saves are migrated without losing existing progress. Save records carry a format version; damaged or newer unsupported records are preserved and not overwritten. Continue Game is automatic on reload. **Save** writes immediately; **New Life** archives the current life and starts over. Archives use format version 2; legacy archives remain readable, and new archives retain illness and treatment history in their saved state. Death archives include the final character record and cause. The history panel inspects archived status and completed objectives without loading that state into the active character. Deletion requires confirmation. Restoring an archived life and selectable save slots are not implemented.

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
- `src/database/shopData.js` — fixed store catalog, prices, and initial stock.
- `src/database/jobData.js` — fixed job catalog, wages, and work-session rules.
- `src/database/foodData.js` — food nutrition values.
- `src/database/survivalSystem.js` — centralized hunger, exhaustion, recovery, and condition rules.
- `src/database/storyData.js` — quest objectives, dialogue choices, and story text.
- `src/database/actionProcessor.js` — validated game actions and protected state updates.
- `src/game/WorldScene.js` — isometric Phaser world and hover identity.
- `src/stores/gameStore.js` — shared Zustand game state.
- `src/systems/sqlWorkerClient.js` — worker deadlines, recovery, and stale-response protection.
- `src/systems/saveSystem.js` — active-save load, validation, and persistence.
- `src/systems/archiveSystem.js` — versioned, read-only archive access and confirmed deletion.
- `src/components/SqlEditor.jsx` — on-demand CodeMirror editor.
- `tests/` — SQL boundary, quest, and IndexedDB tests.
