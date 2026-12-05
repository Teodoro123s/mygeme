import initSqlJs from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import privateSchema from "./schema.sql?raw";
import publicSchema from "./publicSchema.sql?raw";
import { dialogueOptions, quest } from "./storyData.js";
import { clues, connections, locations, residents } from "./worldData.js";

export { dialogueOptions, quest } from "./storyData.js";
export { clues, connections, locations, residents } from "./worldData.js";

let databasesPromise;

function insertRows(db, sql, rows) {
  if (!rows.length) return;
  seedTable(db, sql, rows);
}

function seedTable(db, sql, rows) {
  const statement = db.prepare(sql);
  try {
    rows.forEach((row) => statement.run(row));
  } finally {
    statement.free();
  }
}

function staticWorldRows() {
  const locationRows = locations.map((location) => [
    location.id,
    location.name,
    location.type,
    `${location.name} in a quiet provincial barangay.`,
  ]);
  const connectionRows = connections.flatMap(([from, to]) => [
    [from, to],
    [to, from],
  ]);
  return { locationRows, connectionRows };
}

function seedPublicDatabase(queryDb) {
  const { locationRows, connectionRows } = staticWorldRows();
  seedTable(queryDb, "INSERT INTO locations VALUES (?, ?, ?, ?)", locationRows);
  seedTable(queryDb, "INSERT INTO location_connections VALUES (?, ?)", connectionRows);
  seedTable(queryDb, "INSERT INTO quests VALUES (?, ?, ?, ?)", [[
    quest.id,
    quest.title,
    quest.description,
    quest.reward_money,
  ]]);
  queryDb.run("PRAGMA query_only = ON");
}

function availableDialogueOptions(state) {
  if (state.activeConversation === null) return [];
  return dialogueOptions.filter((option) => {
    if (option.resident_id !== state.activeConversation) return false;
    if (option.option_key === "MARIA_PACKAGE") {
      return state.quest.status === "active" && state.quest.stage === 0;
    }
    if (option.option_key === "MARIA_SIGHTING") {
      return state.quest.status !== "available";
    }
    if (option.option_key === "JUN_ROUTE") {
      return state.quest.status === "active" && state.quest.stage === 2;
    }
    return true;
  });
}

export function syncPublicDatabase(queryDb, state) {
  queryDb.run("PRAGMA query_only = OFF");
  let transactionOpen = false;
  try {
    queryDb.run("BEGIN IMMEDIATE");
    transactionOpen = true;
    [
      "residents",
      "clues",
      "quest_objectives",
      "dialogue_options",
      "player_status",
      "conversation_history",
    ].forEach((table) => queryDb.run(`DELETE FROM ${table}`));

    insertRows(queryDb, "INSERT INTO residents VALUES (?, ?, ?, ?, ?, ?)",
      residents.filter((person) => person.location_id === state.character.locationId).map((person) => [
        person.id,
        person.name,
        person.occupation,
        person.personality,
        person.location_id,
        person.basic_dialogue,
      ]));
    insertRows(queryDb, "INSERT INTO clues VALUES (?, ?, ?, ?)",
      clues.filter((clue) => state.discoveries.clueIds.includes(clue.id)).map((clue) => [
        clue.id,
        clue.name,
        clue.location_id,
        clue.description,
      ]));
    const visibleObjectives = state.quest.status === "available"
      ? []
      : state.quest.status === "completed"
        ? quest.objectives
        : quest.objectives.slice(0, Math.min(state.quest.stage + 2, quest.objectives.length));
    insertRows(queryDb, "INSERT INTO quest_objectives VALUES (?, ?, ?, ?)",
      visibleObjectives.map((description, index) => [index + 1, quest.id, index + 1, description]));
    insertRows(queryDb, "INSERT INTO dialogue_options VALUES (?, ?, ?, ?)",
      availableDialogueOptions(state).map((option) => [
        option.id,
        option.resident_id,
        option.prompt,
        option.option_key,
      ]));
    seedTable(queryDb, `INSERT INTO player_status
      (player_name, health, hunger, energy, money, location_id, day, minutes, weather)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [[
      state.character.name,
      state.character.health,
      state.character.hunger,
      state.character.energy,
      state.character.money,
      state.character.locationId,
      state.day,
      state.minutes,
      state.weather,
    ]]);
    insertRows(queryDb, `INSERT INTO conversation_history
      (resident_id, entry_type, message, day, minutes) VALUES (?, ?, ?, ?, ?)`,
    state.conversationHistory.map((entry) => [
      entry.residentId,
      entry.type,
      entry.message,
      entry.day,
      entry.minutes,
    ]));
    queryDb.run("COMMIT");
    transactionOpen = false;
  } catch (error) {
    if (transactionOpen) queryDb.run("ROLLBACK");
    throw error;
  } finally {
    queryDb.run("PRAGMA query_only = ON");
  }
}

export async function initializeGameDatabase() {
  if (!databasesPromise) {
    databasesPromise = initSqlJs({ locateFile: () => wasmUrl }).then((SQL) => {
      const privateDb = new SQL.Database();
      const queryDb = new SQL.Database();
      privateDb.run(privateSchema);
      queryDb.run(publicSchema);

      const { locationRows, connectionRows } = staticWorldRows();
      seedTable(privateDb, "INSERT INTO locations VALUES (?, ?, ?, ?)", locationRows);
      seedPublicDatabase(queryDb);
      seedTable(privateDb, "INSERT INTO location_connections VALUES (?, ?)", connectionRows);

      const residentRows = residents.map((person) => [
        person.id,
        person.name,
        person.occupation,
        person.personality,
        person.location_id,
        person.basic_dialogue,
      ]);
      seedTable(privateDb, "INSERT INTO residents VALUES (?, ?, ?, ?, ?, ?)", residentRows);
      const clueRows = clues.map((clue) => [clue.id, clue.name, clue.location_id, clue.description]);
      seedTable(privateDb, "INSERT INTO clues VALUES (?, ?, ?, ?)", clueRows);

      seedTable(privateDb, "INSERT INTO players VALUES (?, ?)", [[1, "Bayan"]]);
      seedTable(privateDb, "INSERT INTO player_status VALUES (?, ?, ?, ?, ?, ?)", [[1, 100, 0, 100, 500, 1]]);
      seedTable(privateDb, "INSERT INTO game_clock VALUES (?, ?, ?, ?)", [[1, 1, 480, "Sunny"]]);
      seedTable(privateDb, "INSERT INTO quests VALUES (?, ?, ?, ?)", [[quest.id, quest.title, quest.description, quest.reward_money]]);
      seedTable(privateDb, "INSERT INTO player_quests VALUES (?, ?, ?, ?)", [[1, 1, "available", 0]]);
      const objectiveRows = quest.objectives.map((description, index) => [index + 1, quest.id, index + 1, description]);
      seedTable(privateDb, "INSERT INTO quest_objectives VALUES (?, ?, ?, ?)", objectiveRows);
      const optionRows = dialogueOptions.map((option) => [
        option.id,
        option.resident_id,
        option.prompt,
        option.option_key,
      ]);
      seedTable(privateDb, "INSERT INTO dialogue_options VALUES (?, ?, ?, ?)", optionRows);
      seedTable(privateDb, "INSERT INTO player_quest_objectives VALUES (?, ?, ?)",
        quest.objectives.map((_, index) => [1, index + 1, 0]));
      return { privateDb, queryDb };
    }).catch((error) => {
      databasesPromise = undefined;
      throw error;
    });
  }
  return databasesPromise;
}

