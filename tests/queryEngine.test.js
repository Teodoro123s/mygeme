import initSqlJs from "sql.js";
import { resolve } from "node:path";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { parseSingleStatement, parseValidatedAction, runPlayerSql } from "../src/database/queryEngine.js";
import {
  applyAction,
  createInitialGameState,
  resetProtectedState,
  resolveAction,
  syncProtectedDatabase,
} from "../src/database/actionProcessor.js";
import privateSchema from "../src/database/schema.sql?raw";
import publicSchema from "../src/database/publicSchema.sql?raw";
import {
  clues,
  connections,
  dialogueOptions,
  locations,
  residents,
  syncPublicDatabase,
} from "../src/database/initialize.js";
import { quest } from "../src/database/storyData.js";

let SQL;
const openDatabases = [];

beforeAll(async () => {
  SQL = await initSqlJs({
    locateFile: (filename) => resolve("node_modules", "sql.js", "dist", filename),
  });
});

afterEach(() => {
  openDatabases.splice(0).forEach((database) => database.close());
});

function seed(db, sql, rows) {
  if (!rows.length) return;
  const statement = db.prepare(sql);
  try {
    rows.forEach((row) => statement.run(row));
  } finally {
    statement.free();
  }
}

function createDatabases(state = createInitialGameState()) {
  const privateDb = new SQL.Database();
  const queryDb = new SQL.Database();
  openDatabases.push(privateDb, queryDb);
  privateDb.run(privateSchema);
  queryDb.run(publicSchema);
  const locationRows = locations.map((location) => [
    location.id,
    location.name,
    location.type,
    `${location.name} in a quiet provincial barangay.`,
  ]);
  const connectionRows = connections.flatMap(([from, to]) => [[from, to], [to, from]]);
  seed(privateDb, "INSERT INTO locations VALUES (?, ?, ?, ?)", locationRows);
  seed(privateDb, "INSERT INTO location_connections VALUES (?, ?)", connectionRows);
  seed(privateDb, "INSERT INTO residents VALUES (?, ?, ?, ?, ?, ?)", residents.map((person) => [
    person.id, person.name, person.occupation, person.personality, person.location_id, person.basic_dialogue,
  ]));
  seed(privateDb, "INSERT INTO clues VALUES (?, ?, ?, ?)", clues.map((clue) => [
    clue.id, clue.name, clue.location_id, clue.description,
  ]));
  privateDb.run("INSERT INTO players VALUES (1, 'Bayan')");
  privateDb.run("INSERT INTO player_status VALUES (1, 100, 0, 100, 500, 1)");
  privateDb.run("INSERT INTO game_clock VALUES (1, 1, 480, 'Sunny')");
  privateDb.run("INSERT INTO quests VALUES (?, ?, ?, ?)", [quest.id, quest.title, quest.description, quest.reward_money]);
  privateDb.run("INSERT INTO player_quests VALUES (1, 1, 'available', 0)");
  seed(privateDb, "INSERT INTO quest_objectives VALUES (?, ?, ?, ?)",
    quest.objectives.map((description, index) => [index + 1, quest.id, index + 1, description]));
  seed(privateDb, "INSERT INTO player_quest_objectives VALUES (?, ?, ?)",
    quest.objectives.map((_, index) => [1, index + 1, 0]));
  seed(privateDb, "INSERT INTO dialogue_options VALUES (?, ?, ?, ?)", dialogueOptions.map((option) => [
    option.id, option.resident_id, option.prompt, option.option_key,
  ]));
  seed(queryDb, "INSERT INTO locations VALUES (?, ?, ?, ?)", locationRows);
  seed(queryDb, "INSERT INTO location_connections VALUES (?, ?)", connectionRows);
  seed(queryDb, "INSERT INTO quests VALUES (?, ?, ?, ?)", [[
    quest.id, quest.title, quest.description, quest.reward_money,
  ]]);
  queryDb.run("PRAGMA query_only = ON");
  syncPublicDatabase(queryDb, state);
  return { privateDb, queryDb };
}

describe("SQL statement boundary", () => {
  it("parses a single real SQLite SELECT statement", async () => {
    await expect(parseSingleStatement("SELECT name FROM residents;")).resolves.toMatchObject({ type: "select" });
  });

  it("rejects multiple statements, including a write after a read", async () => {
    await expect(parseSingleStatement("SELECT 1; UPDATE players SET money = 0")).rejects.toThrow(
      "Only one SQL statement can be run at a time.",
    );
  });

  it("accepts only a single literal action request", async () => {
    const ast = await parseSingleStatement(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('TRAVEL', 2);",
    );
    expect(parseValidatedAction(ast)).toEqual({ actionType: "TRAVEL", targetId: 2 });
  });

  it("rejects arbitrary writes and injected action values", async () => {
    const update = await parseSingleStatement("UPDATE players SET money = 0");
    expect(() => parseValidatedAction(update)).toThrow();
    await expect(parseSingleStatement(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('TRAVEL', 2); DELETE FROM players;",
    )).rejects.toThrow("Only one SQL statement can be run at a time.");
  });

  it.each([
    "INSERT OR REPLACE INTO player_actions (action_type, target_id) VALUES ('TRAVEL', 2)",
    "INSERT OR IGNORE INTO player_actions (action_type, target_id) VALUES ('TRAVEL', 2)",
    "INSERT INTO player_actions (action_type, target_id) VALUES ('TRAVEL', 2 + 1)",
    "INSERT INTO player_actions (action_type, target_id) VALUES ('TRAVEL', (SELECT 2))",
    "INSERT INTO player_actions (action_type, target_id) VALUES ('TRAVEL', 2) RETURNING target_id",
  ])("rejects non-literal or extended action SQL: %s", async (statement) => {
    const ast = await parseSingleStatement(statement);
    expect(() => parseValidatedAction(ast)).toThrow();
  });

  it("reports empty and malformed SQL clearly", async () => {
    await expect(runPlayerSql("  ", createInitialGameState())).rejects.toThrow("Enter a SQL statement first.");
    await expect(parseSingleStatement("SELEC FROM")).rejects.toThrow("SQL syntax error.");
  });

  it("returns rows from the public SQLite database and hides protected tables", async () => {
    const databases = createDatabases();
    const state = createInitialGameState();
    await expect(runPlayerSql("SELECT id, name FROM locations ORDER BY id;", state, databases))
      .resolves.toMatchObject({
        kind: "query",
        result: [{
          columns: ["id", "name"],
          values: [
            [1, "Player's House"],
            [2, "Sari-Sari Store"],
            [3, "Barangay Hall"],
            [4, "School"],
            [5, "Barangay Plaza"],
          ],
        }],
      });
    await expect(runPlayerSql("SELECT money, location_id FROM player_status;", state, databases))
      .resolves.toMatchObject({ result: [{ values: [[500, 1]] }] });
    await expect(runPlayerSql("SELECT * FROM players;", state, databases))
      .rejects.toThrow("no such table: players");
    await expect(runPlayerSql("SELECT * FROM missing_table;", state, databases))
      .rejects.toThrow("no such table: missing_table");
    expect(databases.privateDb.exec("PRAGMA foreign_key_check")).toEqual([]);
    expect(databases.queryDb.exec("PRAGMA query_only")[0].values[0][0]).toBe(1);
  });

  it.each([
    "UPDATE player_status SET money = 0",
    "INSERT INTO residents VALUES (2, 'Intruder', 'None', 'None', 1, 'Hi')",
    "DELETE FROM locations",
  ])("rejects unauthorized write: %s", async (statement) => {
    const databases = createDatabases();
    await expect(runPlayerSql(statement, createInitialGameState(), databases))
      .rejects.toThrow("Only SELECT queries and validated player_actions are allowed.");
    expect(databases.queryDb.exec("SELECT COUNT(*) FROM locations")[0].values[0][0]).toBe(5);
  });

  it("rejects PRAGMA, recursive CTEs, unsupported functions, and over-limit results", async () => {
    const databases = createDatabases();
    const state = createInitialGameState();
    await expect(runPlayerSql("PRAGMA query_only = OFF", state, databases)).rejects.toThrow("SQL syntax error");
    await expect(runPlayerSql("CREATE TABLE injected (value INTEGER)", state, databases))
      .rejects.toThrow("Only SELECT");
    await expect(runPlayerSql(
      "WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n) SELECT x FROM n",
      state,
      databases,
    )).rejects.toThrow("Common table expressions");
    await expect(runPlayerSql("SELECT randomblob(1000)", state, databases))
      .rejects.toThrow("function is not supported");
    databases.queryDb.run("PRAGMA query_only = OFF");
    databases.queryDb.run("CREATE TABLE limit_test (value INTEGER)");
    seed(databases.queryDb, "INSERT INTO limit_test VALUES (?)", Array.from({ length: 201 }, (_, index) => [index]));
    databases.queryDb.run("CREATE TABLE byte_test (value TEXT)");
    seed(databases.queryDb, "INSERT INTO byte_test VALUES (?)",
      Array.from({ length: 40 }, () => ["x".repeat(2000)]));
    databases.queryDb.run("CREATE TABLE column_test (a,b,c,d,e,f,g,h,i,j,k,l,m,n,o,p,q,r,s,t,u)");
    databases.queryDb.run("PRAGMA query_only = ON");
    await expect(runPlayerSql("SELECT value FROM limit_test", state, databases))
      .rejects.toThrow("limited to 200 rows");
    await expect(runPlayerSql("SELECT value FROM byte_test", state, databases))
      .rejects.toThrow("limited to 65536 bytes");
    await expect(runPlayerSql("SELECT * FROM column_test", state, databases))
      .rejects.toThrow("limited to 20 columns");
    await expect(runPlayerSql(
      "SELECT 1 FROM locations a JOIN locations b ON 1=1 JOIN locations c ON 1=1 JOIN locations d ON 1=1 JOIN locations e ON 1=1 JOIN locations f ON 1=1",
      state,
      databases,
    )).rejects.toThrow("limited to 5 table references");
    await expect(runPlayerSql(`SELECT 1 -- ${"x".repeat(2049)}`, state, databases))
      .rejects.toThrow("limited to 2048 characters");
    expect(() => databases.queryDb.run("DELETE FROM locations")).toThrow();
  });

  it("projects only contextually discovered data and updates it with validated actions", async () => {
    const state = createInitialGameState();
    const databases = createDatabases(state);
    const query = (sql) => runPlayerSql(sql, state, databases);
    const action = async (type, id) => {
      const response = await runPlayerSql(
        `INSERT INTO player_actions (action_type, target_id) VALUES ('${type}', ${id})`,
        state,
        databases,
      );
      Object.assign(state, response.state);
    };

    expect((await query("SELECT * FROM residents")).result[0].values).toEqual([]);
    expect((await query("SELECT * FROM clues")).result[0].values).toEqual([]);
    expect((await query("SELECT * FROM dialogue_options")).result[0].values).toEqual([]);
    expect((await query("SELECT * FROM quest_objectives")).result[0].values).toEqual([]);

    await action("TRAVEL", 2);
    expect((await query("SELECT name FROM residents")).result[0].values).toEqual([["Aling Maria"]]);
    await action("TALK", 1);
    await action("ACCEPT_QUEST", 1);
    expect((await query("SELECT id FROM dialogue_options ORDER BY id")).result[0].values).toEqual([[1], [2]]);
    expect((await query("SELECT sequence FROM quest_objectives ORDER BY sequence")).result[0].values).toEqual([[1], [2]]);
    await action("DIALOGUE", 1);
    await action("TRAVEL", 5);
    expect((await query("SELECT id, name FROM clues")).result[0].values).toEqual([[1, "Muddy Receipt"]]);
    expect((await query("SELECT COUNT(*) FROM conversation_history")).result[0].values).toEqual([[2]]);
    expect(databases.privateDb.exec("PRAGMA foreign_key_check")).toEqual([]);
  });

  it("rejects attempts to smuggle protected writes through multiple statements", async () => {
    const databases = createDatabases();
    await expect(runPlayerSql(
      "SELECT name FROM locations; UPDATE player_status SET money = 0",
      createInitialGameState(),
      databases,
    )).rejects.toThrow("Only one SQL statement can be run at a time.");
  });
});

describe("game action validation", () => {
  it("allows connected travel and rejects a disconnected destination", () => {
    const initial = createInitialGameState();
    expect(resolveAction("TRAVEL", 2, initial).state.character.locationId).toBe(2);
    expect(() => resolveAction("TRAVEL", 1, initial)).toThrow("not connected");
    const plaza = { ...initial, character: { ...initial.character, locationId: 5 } };
    expect(resolveAction("TRAVEL", 3, plaza).state.character.locationId).toBe(3);
    expect(() => resolveAction("TRAVEL", 4, initial)).toThrow("not connected");
    expect(() => resolveAction("TRAVEL", 99, initial)).toThrow("does not exist");
  });

  it("wraps time into the next day and clamps survival values", () => {
    const lateState = createInitialGameState();
    lateState.minutes = 1430;
    lateState.character.energy = 3;
    lateState.character.hunger = 98;
    const next = resolveAction("TRAVEL", 2, lateState).state;
    expect(next.day).toBe(2);
    expect(next.minutes).toBe(10);
    expect(next.character.energy).toBe(0);
    expect(next.character.hunger).toBe(100);
    expect(lateState.day).toBe(1);
    expect(lateState.minutes).toBe(1430);
  });

  it("requires the quest steps in order before awarding money", () => {
    let state = createInitialGameState();
    expect(() => resolveAction("ACCEPT_QUEST", 1, state)).toThrow("Talk to Aling Maria");
    state = resolveAction("TRAVEL", 2, state).state;
    state = resolveAction("TALK", 1, state).state;
    state = resolveAction("ACCEPT_QUEST", 1, state).state;
    expect(() => resolveAction("DIALOGUE", 1, state)).not.toThrow();
    const mariaClue = resolveAction("DIALOGUE", 1, state).state;
    expect(mariaClue.quest.stage).toBe(1);
    expect(() => resolveAction("DIALOGUE", 1, mariaClue)).toThrow("already asked");
    const traveled = resolveAction("TRAVEL", 5, state).state;
    expect(() => resolveAction("DIALOGUE", 1, traveled)).toThrow("Talk to the resident");
    state = resolveAction("DIALOGUE", 1, state).state;
    expect(() => resolveAction("INVESTIGATE", 1, state)).toThrow("Barangay Plaza");
    state = resolveAction("TRAVEL", 5, state).state;
    state = resolveAction("INVESTIGATE", 1, state).state;
    expect(() => resolveAction("INVESTIGATE", 1, state)).toThrow("already investigated");
    state = resolveAction("TALK", 5, state).state;
    state = resolveAction("DIALOGUE", 4, state).state;
    state = resolveAction("TRAVEL", 3, state).state;
    state = resolveAction("TRAVEL", 4, state).state;
    const completed = resolveAction("INVESTIGATE", 2, state).state;
    expect(completed.quest.status).toBe("completed");
    expect(completed.character.money).toBe(600);
    expect(completed.inventory).toEqual([{ item_name: "Delivered Package", quantity: 1 }]);
    expect(() => resolveAction("INVESTIGATE", 2, completed)).toThrow("Accept The Missing Package");
    expect(completed.character.money).toBe(600);
  });

  it("rejects distant residents and dialogue options from another conversation", () => {
    const state = createInitialGameState();
    expect(() => resolveAction("TALK", 1, state)).toThrow("not at your current location");
    const atStore = { ...state, character: { ...state.character, locationId: 2 } };
    const mariaTalk = resolveAction("TALK", 1, atStore).state;
    expect(() => resolveAction("DIALOGUE", 4, mariaTalk)).toThrow("offers that dialogue option");
    expect(() => resolveAction("DIALOGUE", 999, mariaTalk)).toThrow("does not exist");
  });
});

describe("protected SQLite state", () => {
  it("commits valid actions and leaves invalid actions untouched", () => {
    const databases = createDatabases();
    const initial = createInitialGameState();
    const traveled = applyAction(databases.privateDb, "TRAVEL", 2, initial);
    expect(traveled.state.character.locationId).toBe(2);
    expect(databases.privateDb.exec("SELECT location_id FROM player_status")[0].values[0][0]).toBe(2);
    expect(databases.privateDb.exec("SELECT action_type FROM player_actions")[0].values[0][0]).toBe("TRAVEL");

    expect(() => applyAction(databases.privateDb, "TRAVEL", 99, traveled.state)).toThrow("does not exist");
    expect(databases.privateDb.exec("SELECT location_id FROM player_status")[0].values[0][0]).toBe(2);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM player_actions")[0].values[0][0]).toBe(1);
  });

  it("rolls back all protected updates when a database constraint rejects an action", () => {
    const { privateDb } = createDatabases();
    const invalidState = createInitialGameState();
    invalidState.character.money = -1;
    expect(() => syncProtectedDatabase(privateDb, invalidState)).toThrow("could not be committed");
    expect(privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(500);
    expect(privateDb.exec("SELECT COUNT(*) FROM player_actions")[0].values[0][0]).toBe(0);
  });

  it("restores the public projection when protected action persistence fails", () => {
    const databases = createDatabases();
    const state = createInitialGameState();
    databases.privateDb.run("DELETE FROM player_quest_objectives WHERE objective_id = 5");
    expect(() => applyAction(
      databases.privateDb,
      "TRAVEL",
      2,
      state,
      databases.queryDb,
    )).toThrow("could not be committed");
    expect(databases.privateDb.exec("SELECT location_id FROM player_status")[0].values[0][0]).toBe(1);
    expect(databases.queryDb.exec("SELECT money, location_id FROM player_status")[0].values[0]).toEqual([500, 1]);
    expect(databases.queryDb.exec("PRAGMA query_only")[0].values[0][0]).toBe(1);
  });

  it("resets protected state and action history for a new life", () => {
    const { privateDb, queryDb } = createDatabases();
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    state = resolveAction("TALK", 1, state).state;
    syncProtectedDatabase(privateDb, state, { type: "TALK", targetId: 1 });
    expect(privateDb.exec("SELECT COUNT(*) FROM conversations")[0].values[0][0]).toBe(1);
    resetProtectedState(privateDb, createInitialGameState(), queryDb);
    expect(privateDb.exec("SELECT location_id, money FROM player_status")[0].values[0]).toEqual([1, 500]);
    expect(privateDb.exec("SELECT COUNT(*) FROM player_actions")[0].values[0][0]).toBe(0);
    expect(privateDb.exec("SELECT COUNT(*) FROM conversations")[0].values[0][0]).toBe(0);
    expect(queryDb.exec("SELECT location_id FROM player_status")[0].values[0][0]).toBe(1);
    expect(queryDb.exec("SELECT COUNT(*) FROM residents")[0].values[0][0]).toBe(0);
    expect(queryDb.exec("SELECT COUNT(*) FROM conversation_history")[0].values[0][0]).toBe(0);
  });
});
