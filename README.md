# SQL Barangay: Life by Query

A browser-based, client-side single-player barangay life simulation. SQL is the only gameplay control surface: use the terminal to inspect public records and submit validated actions. The map is visual only; there are no click-to-play or keyboard-movement controls.

## Run locally

Use Node.js 20 LTS and npm 10 or newer.

```sh
npm install
npm run dev
```

Run the application tests with:

```sh
npm test
```

Create a production build with `npm run build` and serve it locally with `npm run preview`.

## Static deployment

The project is a static Vite application and does not require a server, hosted database, account system, or API for core gameplay. GitHub Pages is the prepared deployment target. The repository includes a manually triggered GitHub Actions workflow; it does not deploy on push. In repository settings, choose **Settings → Pages → Build and deployment → GitHub Actions**, then run **Deploy to GitHub Pages** from the Actions tab when you are ready to publish. Do not run that workflow unless you intend to deploy the current commit.

The workflow builds for the repository subpath (`/mygeme/`) and stamps the footer with the commit SHA. For a local GitHub Pages-path preview in PowerShell:

```powershell
$env:GITHUB_PAGES = "true"
$env:VITE_BUILD_ID = "local-preview"
npm run build
npm run preview -- --host 127.0.0.1 --port 5297 --strictPort
```

In another terminal, open `http://127.0.0.1:5297/mygeme/`. For the default root-path build, use `npm run build` and `npm run preview` instead. There is no client-side router, so no SPA route-rewrite rule is required. The checked-in workflow is manual only; public deployment has not been authorized or performed as part of this phase.

## Local save expectations

Progress is stored in IndexedDB for the active browser origin. Saves are not synced between browsers or devices. Clearing site/browser data can remove progress; private browsing may not retain it. Changing host, scheme, or port changes the origin and will not automatically transfer saves. Browser developer tools can inspect or modify local JavaScript and saved data; the SQL validation boundary is a gameplay rule, not a tamper-proof security boundary. Do not store passwords, API keys, or other secrets in this client application. There is no save export/import feature.

## Automated validation

Run the unit and integration suite:

```sh
npm test
```

Install browser binaries once, then run the browser acceptance journey:

```sh
npx playwright install chrome msedge firefox
npm run test:e2e
```

The acceptance suite starts an isolated production preview on port `5297`, uses one clean browser context per run, executes real SQL in the application, tests worker recovery and save/restore, and runs axe-core. Individual projects may be run with `npm run test:e2e -- --project=chrome`, `edge`, or `firefox`. Release evidence is documented in `docs/PHASE-4-1-RELEASE-VALIDATION.md`.

## Play

The map is for exploring visually; buildings and residents are not gameplay buttons. Hover over residents for a name and occupation, then use SQL to interact. The editor supports SQL syntax highlighting, query history, example queries, and Ctrl+Enter (Cmd+Enter on macOS).

## Feature overview

Implemented systems include the connected barangay map, scheduled residents and businesses, weather, the introductory quest, fixed-price store and employment loops, survival and treatment, relationships and gossip, nighttime safety, community events, the optional mystery with four endings, optional resident story arcs, seeded life backgrounds, fishing, cooking, errands, IndexedDB saves, death/retirement archives, and fresh-life isolation. Gameplay actions are submitted only through validated SQL; the React panels and Phaser scene display state but do not provide click-to-play controls.

Not implemented by design: multiplayer, online accounts or leaderboards, dynamic pricing, AI-generated content, combat, complex crafting/farming, selectable save slots, or restoring an archived life as active.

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

Store purchases and sales accept one item per action, and require the player to be at location 2:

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

## Fishing, cooking, and errands

The public activity tables show only currently discoverable information:

```sql
SELECT spot_id, location_name, is_available, reason
FROM available_fishing_spots;
```

```sql
SELECT recipe_id, recipe_name, ingredients, output_name, hunger_restore,
       location_ids, duration_minutes, energy_cost
FROM available_recipes;
```

```sql
SELECT errand_id, title, giver_name, receiver_name, required_item,
       delivery_location, reward_pesos
FROM available_errands;
```

Fish at the Riverside (`location_id = 11`) during the listed daylight and weather conditions. Each attempt costs time and energy, is limited per day, records its outcome, and uses the current life seed for a reproducible catch result:

```sql
INSERT INTO player_actions (action_type, target_id)
VALUES ('FISH', 11);
```

Cook at Player's House (`1`) or the Carinderia (`7`), using a `recipe_id` from `available_recipes` as the action target. Recipes are Cooked Fish (1 Fresh Fish), Rice Meal (1 Rice), and Fish and Rice Meal (1 of each). Cooking consumes the listed ingredients only when the protected transaction succeeds; resulting food can be eaten with `EAT_ITEM`.

```sql
INSERT INTO player_actions (action_type, target_id)
VALUES ('COOK', 1);
```

Errands are optional and discovered by asking Maria or Isko about their delivery offer through the matching `dialogue_options` entry. Accept at the giver's location, then deliver to the named resident at the required location. Both residents must be present and available; the requested item is consumed and the modest reward is granted once:

```sql
INSERT INTO player_actions (action_type, target_id)
VALUES ('ACCEPT_ERRAND', 1);
```

```sql
INSERT INTO player_actions (action_type, target_id)
VALUES ('COMPLETE_ERRAND', 1);
```

Activity histories and inventory changes are part of the current life save and are kept in archived lives. New lives start with independent activity and inventory state.

## Supported action reference

Every action uses the same validated statement shape; target IDs must come from the corresponding public query results and must meet current location, schedule, item, time, and resource requirements:

```sql
INSERT INTO player_actions (action_type, target_id)
VALUES ('ACTION_TYPE', 1);
```

Implemented action types:

- World and original quest: `TRAVEL`, `TALK`, `DIALOGUE`, `ACCEPT_QUEST`, `INVESTIGATE`.
- Store, job, and survival: `BUY_ITEM`, `SELL_ITEM`, `ACCEPT_JOB`, `WORK`, `LEAVE_JOB`, `EAT_ITEM` (optional `quantity`), `SLEEP`, `MEDICAL_TREATMENT`.
- Activities: `FISH`, `COOK`, `ACCEPT_ERRAND`, `COMPLETE_ERRAND`.
- Gossip and relationships: `LISTEN_GOSSIP`, `ASK_ABOUT`, `VERIFY_RUMOR`, `INVESTIGATE_GOSSIP`.
- Community events and safety: `JOIN_EVENT`, `PARTICIPATE_ACTIVITY`, `LEAVE_EVENT`, `HIDE`, `STOP_HIDING`.
- Mystery: `START_MYSTERY`, `EXAMINE_EVIDENCE`, `CONNECT_EVIDENCE`, `MAKE_DECISION`, `COMPLETE_OBJECTIVE`, `REVEAL_STORY`, `REPAIR_TRUST`, `CHOOSE_ENDING`, `VIEW_EPILOGUE`.
- Optional character stories: `START_CHARACTER_STORY`, `COMPLETE_CHARACTER_STORY_OBJECTIVE`, `INVESTIGATE_CHARACTER_STORY_EVIDENCE`, `EXAMINE_CHARACTER_STORY_EVIDENCE`, `MAKE_CHARACTER_STORY_DECISION`, `COMPLETE_CHARACTER_STORY`, `ABANDON_CHARACTER_STORY`.
- Life setup: `CHOOSE_BACKGROUND`.

`SELECT` is read-only and uses a separate public SQLite projection. Do not query or attempt to modify protected state tables. Invalid action requests return a gameplay error and do not intentionally consume time or resources.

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

## Balance and difficulty

Important tunable values live in [`src/database/balanceConfig.js`](./src/database/balanceConfig.js), rather than being duplicated across the action processor and UI. Current starting resources are 100 health, 100 energy, no hunger, and ₱500. Hunger rises by 6 per in-game hour; severe hunger and exhaustion cause gradual, clock-based damage rather than random damage. Jobs pay ₱100–₱150 per two-hour session, with a 20-energy cost and a four-session daily cap. Basic food costs ₱12–₱55 and restores 24–55 hunger. A medical visit costs ₱55 and can restore 30 health and 35 energy.

Fishing takes 30 minutes and 8 energy, with a three-attempt daily cap; outcomes are reproducible from the current life seed and attempt/day. Errands cost time and a requested item; their ₱15 and ₱18 rewards cover the current ₱12 bread and ₱15 water costs with a ₱3 margin, plus a small relationship improvement. These are fixed prototype values, not dynamic prices. Health can recover through sleep or treatment, and zero health results only from the stated survival/activity consequences.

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

The public query database is a trusted projection, not a copy of the protected game database. It includes the world map and connections, progressive quest and mystery data, a safe `player_status` row, current clock/weather/resident/business projections, store and inventory projections, read-only jobs/treatment/rest boards, and life/activity projections such as `available_fishing_spots`, `available_recipes`, `available_errands`, and the player's own activity histories. Hidden errands, future schedules, private dialogue, and undiscovered story information are withheld. The detailed `residents` table is scoped to the current location; `resident_status` exposes only public identities and current presence. Dialogue choices require the relevant conversation and prerequisites; objectives and clues are revealed progressively; `conversation_history` contains only conversations already heard.

Player SQL is read-only and limited to one statement, 2,048 characters, 128 AST nodes / 12 levels of nesting, 20 result columns, 200 rows, and 64 KiB of returned data. Recursive CTEs and unapproved SQL functions are rejected. The only state-changing statement is the validated `player_actions` form. SQL parsing, validation, and SQLite execution run in a Web Worker; a 1.5-second execution deadline terminates the worker, and the next query recreates it from the last acknowledged game state. Worker initialization has a separate 15-second deadline. These limits protect normal gameplay execution, not a hostile owner of the browser.

## SQL and game-state boundary

The SQL parser accepts one statement at a time. `SELECT` queries execute against a separate SQLite database with `query_only` enabled. Both databases are owned by the SQL worker; protected player state, discoveries, conversations, quest completion, inventory, and action history cannot be queried or modified through the SQL terminal. After a validated action is committed in the worker, its response updates React and Phaser. If the worker is terminated before acknowledging an action, that worker's in-memory database is discarded and the saved game is unchanged.

State changes use `INSERT INTO player_actions (action_type, target_id) VALUES ('ACTION', id)`; `EAT_ITEM` also accepts an optional `quantity` column. The action processor checks target types, connectivity, scheduled resident location and availability, dialogue context, quest order, store and health-center locations and hours, product stock, available money, owned food, medical eligibility, job location, full-session work hours, energy, and daily session limits before applying changes in a protected SQLite transaction. Wage payments are keyed to completed work sessions; quest progress is monotonic, and duplicate clues cannot replay rewards. Invalid actions do not update the game state or consume time.

This is a client-only single-player prototype, not a tamper-proof service: a user with browser developer tools can inspect or alter local JavaScript and IndexedDB data. The SQL terminal boundary protects ordinary in-game queries, not a hostile owner of the browser. The underlying protected inventory, fixed product data, store stock, transaction history, and player money cannot be read or changed through player SQL; `inventory` is a read-only projection of item names and quantities.

## Save data

The active life is automatically saved in IndexedDB after successful state changes. Save format version 16 includes survival, activity, relationship, mystery, optional story, employment, event, inventory, and transaction histories; supported older saves are migrated. Save records carry a format version; damaged or newer unsupported records are preserved and not overwritten. Continue Game is automatic on reload. **Save** writes immediately; **New Life** archives the current life and starts over. Archives use format version 3 and preserve completed lives as read-only history, including activity records. Death archives include the final character record and cause. The history panel inspects archived status and completed objectives without loading that state into the active character. Deletion requires confirmation. Restoring an archived life and selectable save slots are not implemented.

## Release status and performance

The current production build was measured with Vite 6.4.6. A prior build measured during this audit had 5,250,896 bytes of JavaScript assets; the current build has 2,866,096 bytes, a 45.4% reduction in total emitted JavaScript. The key change is using the dependency's SQLite-only parser build rather than bundling its general-dialect parser.

| Production asset | Current minified bytes | Prior measured bytes | Loading boundary |
|---|---:|---:|---|
| Application entry | 394,544 | 390,021 | Initial page |
| SQLite parser | 224,808 | 2,618,543 | SQL Worker initialization |
| SQL Worker | 306,125 | 301,713 | First SQL query |
| Phaser world scene | 1,498,727 | 1,498,727 | Dynamically imported after React mounts |
| CodeMirror editor | 441,892 | 441,892 | First editor focus |
| sql.js WASM | 688,280 | 688,280 | SQL Worker initialization |

The parser asset is 91.4% smaller. The initial browser run transferred about 466,081 bytes of JavaScript (entry plus Phaser) versus 464,988 bytes in the earlier run, so initial page transfer has not improved; the Phaser world still loads immediately after the React mount because the world panel is present on the opening screen. One fresh-life first-query smoke run completed in about 1.1 seconds; an earlier run was about 3.1 seconds, but these browser measurements were not controlled benchmarks. Vite still warns that the 1.50 MB minified Phaser scene exceeds its 500 kB chunk threshold.

The SQL editor remains lazy-loaded on focus and SQL parsing/execution stays in a Worker. Automated tests cover worker timeout and replacement; browser smoke covered fresh start, SQL exploration, an NPC conversation, quest acceptance, store purchase, eating, cooking, refresh recovery, archive creation, and fresh-life inventory isolation. The browser smoke did not complete every mystery ending or the full employment/event/death journey; those systems are exercised by automated tests, not by a complete end-to-end browser suite.

The project is a client-side prototype, not a production-secure service. Browser developer tools can modify local JavaScript and IndexedDB; the SQL validation boundary only constrains ordinary in-game SQL. Chromium-based local browser smoke was run; there is no automated cross-browser compatibility or full accessibility test suite. Modern browser support requires ES modules, Web Workers, WebAssembly, and IndexedDB.

## Project structure

- `src/database/schema.sql` — protected SQLite schema.
- `src/database/publicSchema.sql` — player-queryable schema.
- `src/database/worldData.js` — static world metadata shared without loading SQLite.
- `src/database/initialize.js` — schema initialization and seed data, used in the worker.
- `src/database/sqlWorker.js` — worker-owned databases and SQL request handling.
- `src/database/queryEngine.js` — parsed SQL policy and query execution.
- `src/database/gameState.js` — initial state without database dependencies.
- `src/database/balanceConfig.js` — centralized starting, economy, survival, activity, and action-time tuning.
- `src/database/activitySystem.js` — fishing, recipes, and optional errands.
- `src/database/communityEventSystem.js` — scheduled community event rules.
- `src/database/dangerSystem.js` — location risk, hiding, and night encounters.
- `src/database/mysterySystem.js` and `src/database/mysteryEndingSystem.js` — optional investigation and endings.
- `src/database/characterStorySystem.js` — optional resident story arcs.
- `src/database/legacySystem.js` and `src/database/lifeSystem.js` — life setup and archive projections.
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
