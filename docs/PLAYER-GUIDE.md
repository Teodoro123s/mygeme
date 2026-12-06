# Player Guide

## Start a life

Open SQL Barangay in a modern browser with JavaScript, Web Workers, WebAssembly, and IndexedDB enabled. A new character is created automatically when this browser origin has no valid active save. The game restores the active life on later visits.

The map is a visual aid. It is not clickable for movement or interaction; SQL is the only gameplay control.

## Query the barangay

Type a read-only query in the SQL editor and choose **Execute query** or press **Ctrl+Enter** ( **Cmd+Enter** on macOS). For example:

```sql
SELECT id, name, location_type
FROM locations;
```

Use rows returned by public tables to choose valid IDs. Residents and dialogue options may be hidden until discovered or present at the required location. Invalid syntax and unavailable actions appear as an error without applying an action.

## Travel and talk

Travel to a connected location by using its public ID:

```sql
INSERT INTO player_actions (action_type, target_id)
VALUES ('TRAVEL', 2);
```

Query residents currently at your location and speak to one using `TALK`:

```sql
SELECT id, name, occupation
FROM residents
WHERE location_id = 2;
```

```sql
INSERT INTO player_actions (action_type, target_id)
VALUES ('TALK', 1);
```

Schedules and availability affect conversations. After a conversation, query the currently available `dialogue_options` and submit a `DIALOGUE` action with the selected option ID. The introductory quest and optional stories reveal information progressively.

## Work, shop, and activities

At the Sari-Sari Store, inspect `shop_inventory`, then use `BUY_ITEM` or `SELL_ITEM` with an available product ID. Buying and selling require being at the store and the business being open. Sell-back prices are fixed at half the listed purchase price, rounded down.

Inspect `available_jobs`, travel to the workplace, and use `ACCEPT_JOB` followed by `WORK`. A work action takes two in-game hours, costs energy, advances survival needs, and pays the listed fixed wage when it succeeds.

Use `available_fishing_spots`, `available_recipes`, and `available_errands` to learn what is presently available. `FISH`, `COOK`, and errand actions require the listed location, items, schedule, weather, time, and energy conditions. Cooked food can be consumed with `EAT_ITEM`. Weather and business hours can restrict activities.

## Manage survival

The character panel shows health, hunger, energy, money, weather, and in-game time. Time-consuming actions advance the clock; hunger increases with time and work and activities use energy. Buy food, eat items from inventory, rest at a listed location, or seek eligible treatment at the Health Center.

Warnings precede deterministic survival damage. If health reaches zero, the completed life is archived and a fresh life begins. The game does not use random death. A life can also be retired with **New Life**; that archives the current character before starting over.

## Save and archives

Successful state changes are automatically saved to IndexedDB. Use **Save** to write immediately. **Life history** displays read-only archived lives; archived lives cannot be made active again. Deleting an archive requires confirmation and is permanent.

Saves belong to the browser origin (scheme, host, and port), not to an online account. They do not sync across browsers or devices. Clearing browser/site data can delete progress, private browsing may not retain it, and changing the application origin does not move saves. There is no save export/import or cloud backup. Keep a stable browser and hosting origin if you want to continue the same local life.
