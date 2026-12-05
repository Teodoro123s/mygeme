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
import { createInitialStoreInventory, shopProducts } from "../src/database/shopData.js";
import { jobRequirements, jobs } from "../src/database/jobData.js";
import { foodItems, MAX_EAT_QUANTITY } from "../src/database/foodData.js";
import { medicalTreatments } from "../src/database/medicalData.js";
import { SLEEP_LOCATIONS } from "../src/database/survivalSystem.js";
import {
  getBusinessStatus,
  isBusinessActionAvailable,
  isBusinessOpenAt,
} from "../src/database/businessData.js";
import { getResidentWorldStatus, NPC_SCHEDULES } from "../src/database/npcScheduleData.js";
import { getWorldPeriod, getWorldPeriodLabel } from "../src/database/worldTime.js";
import { GOSSIP_CATALOG } from "../src/database/socialData.js";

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
    location.description,
  ]);
  const connectionRows = connections.flatMap(([from, to]) => [[from, to], [to, from]]);
  seed(privateDb, "INSERT INTO locations VALUES (?, ?, ?, ?)", locationRows);
  seed(privateDb, "INSERT INTO location_connections VALUES (?, ?)", connectionRows);
  seed(privateDb, "INSERT INTO residents VALUES (?, ?, ?, ?, ?, ?)", residents.map((person) => [
    person.id, person.name, person.occupation, person.personality, person.usual_location_id, person.basic_dialogue,
  ]));
  seed(privateDb, `INSERT INTO gossip_catalog
    (gossip_id, source_resident_id, subject_resident_id, category, title, content,
     reliability, minimum_relationship, minimum_trust)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, GOSSIP_CATALOG.map((gossip) => [
    gossip.id,
    gossip.sourceResidentId,
    gossip.subjectResidentId,
    gossip.category,
    gossip.title,
    gossip.content,
    gossip.reliability,
    gossip.minimumRelationship,
    gossip.minimumTrust,
  ]));
  seed(privateDb, "INSERT INTO clues VALUES (?, ?, ?, ?)", clues.map((clue) => [
    clue.id, clue.name, clue.location_id, clue.description,
  ]));
  privateDb.run("INSERT INTO players VALUES (1, 'Bayan')");
  privateDb.run("INSERT INTO player_status VALUES (1, 100, 0, 100, 500, 1)");
  privateDb.run("INSERT INTO game_clock VALUES (1, 1, 480, 'Sunny')");
  seed(privateDb, `INSERT INTO player_illness
    (player_id, illness_type, severity, started_day, started_minutes, duration_minutes,
     remaining_minutes, illness_risk_minutes)
    VALUES (?, NULL, NULL, NULL, NULL, NULL, 0, 0)`, [[1]]);
  privateDb.run("INSERT INTO quests VALUES (?, ?, ?, ?)", [quest.id, quest.title, quest.description, quest.reward_money]);
  privateDb.run("INSERT INTO player_quests VALUES (1, 1, 'available', 0)");
  seed(privateDb, "INSERT INTO quest_objectives VALUES (?, ?, ?, ?)",
    quest.objectives.map((description, index) => [index + 1, quest.id, index + 1, description]));
  seed(privateDb, "INSERT INTO player_quest_objectives VALUES (?, ?, ?)",
    quest.objectives.map((_, index) => [1, index + 1, 0]));
  seed(privateDb, "INSERT INTO dialogue_options VALUES (?, ?, ?, ?)", dialogueOptions.map((option) => [
    option.id, option.resident_id, option.prompt, option.option_key,
  ]));
  seed(privateDb, "INSERT INTO store_products VALUES (?, ?, ?, ?)", shopProducts.map((product) => [
    product.id, product.name, product.pricePesos, product.sellPricePesos,
  ]));
  seed(privateDb, "INSERT INTO store_inventory VALUES (?, ?)", createInitialStoreInventory().map((entry) => [
    entry.productId, entry.stock,
  ]));
  seed(privateDb, `INSERT INTO medical_treatments
    (treatment_id, treatment_name, location_id, cost_pesos, health_restore, energy_restore, clears_illness)
    VALUES (?, ?, ?, ?, ?, ?, ?)`, medicalTreatments.map((treatment) => [
    treatment.id,
    treatment.name,
    treatment.locationId,
    treatment.costPesos,
    treatment.healthRestore,
    treatment.energyRestore,
    Number(treatment.clearsIllness),
  ]));
  seed(privateDb, "INSERT INTO jobs VALUES (?, ?, ?, ?)", jobs.map((job) => [
    job.id, job.name, job.locationId, job.wagePesos,
  ]));
  seed(privateDb, `INSERT INTO job_requirements
    (job_id, minimum_energy, max_sessions_per_day, shift_start_minute, shift_end_minute)
    VALUES (?, ?, ?, ?, ?)`, jobRequirements.map((requirement) => [
    requirement.jobId,
    requirement.minimumEnergy,
    requirement.maxSessionsPerDay,
    requirement.shiftStartMinute,
    requirement.shiftEndMinute,
  ]));
  seed(queryDb, "INSERT INTO locations VALUES (?, ?, ?, ?)", locationRows);
  seed(queryDb, "INSERT INTO location_connections VALUES (?, ?)", connectionRows);
  seed(queryDb, "INSERT INTO quests VALUES (?, ?, ?, ?)", [[
    quest.id, quest.title, quest.description, quest.reward_money,
  ]]);
  const locationById = new Map(locations.map((location) => [location.id, location]));
  seed(queryDb, `INSERT INTO available_jobs
    (job_id, job_name, location_id, location_name, wage_per_session, minimum_energy,
     max_sessions_per_day, shift_start_minute, shift_end_minute)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, jobs.map((job) => {
    const requirement = jobRequirements.find((entry) => entry.jobId === job.id);
    return [
      job.id,
      job.name,
      job.locationId,
      locationById.get(job.locationId).name,
      job.wagePesos,
      requirement.minimumEnergy,
      requirement.maxSessionsPerDay,
      requirement.shiftStartMinute,
      requirement.shiftEndMinute,
    ];
  }));
  seed(queryDb, "INSERT INTO food_items VALUES (?, ?, ?)", foodItems.map((item) => [
    item.productId, item.name, item.hungerRestore,
  ]));
  seed(queryDb, `INSERT INTO available_treatments
    (treatment_id, treatment_name, location_id, location_name, cost_pesos, description)
    VALUES (?, ?, ?, ?, ?, ?)`, medicalTreatments.map((treatment) => [
    treatment.id,
    treatment.name,
    treatment.locationId,
    locations.find((location) => location.id === treatment.locationId).name,
    treatment.costPesos,
    treatment.description,
  ]));
  seed(queryDb, `INSERT INTO rest_locations
    (location_id, location_name, rest_type, cost_pesos) VALUES (?, ?, ?, ?)`,
  SLEEP_LOCATIONS.map((restLocation) => [
    restLocation.locationId,
    locations.find((location) => location.id === restLocation.locationId).name,
    restLocation.label,
    restLocation.costPesos,
  ]));
  queryDb.run("PRAGMA query_only = ON");
  syncProtectedDatabase(privateDb, state);
  syncPublicDatabase(queryDb, state);
  return { privateDb, queryDb };
}

describe("expanded barangay world", () => {
  it("preserves original locations and provides a connected, non-duplicated 15-place graph", () => {
    expect(locations.slice(0, 10).map(({ id }) => id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(locations.slice(10).map(({ id, name }) => [id, name])).toEqual([
      [11, "Riverside"],
      [12, "Church"],
      [13, "Residential Area"],
      [14, "Internet Café"],
      [15, "Boarding House"],
    ]);

    const ids = new Set(locations.map(({ id }) => id));
    const adjacency = new Map([...ids].map((id) => [id, new Set()]));
    const uniqueEdges = new Set();
    for (const [from, to] of connections) {
      expect(ids.has(from)).toBe(true);
      expect(ids.has(to)).toBe(true);
      expect(from).not.toBe(to);
      const key = `${Math.min(from, to)}:${Math.max(from, to)}`;
      expect(uniqueEdges.has(key)).toBe(false);
      uniqueEdges.add(key);
      adjacency.get(from).add(to);
      adjacency.get(to).add(from);
    }

    const reached = new Set([1]);
    const queue = [1];
    while (queue.length) {
      for (const neighbor of adjacency.get(queue.shift())) {
        if (reached.has(neighbor)) continue;
        reached.add(neighbor);
        queue.push(neighbor);
      }
    }
    expect(reached).toEqual(ids);
  });

  it("keeps all map anchors in bounds and separated for readable rendering", () => {
    for (const location of locations) {
      expect(location.description.trim().length).toBeGreaterThan(0);
      expect(location.x * 800).toBeGreaterThanOrEqual(50);
      expect(location.x * 800).toBeLessThanOrEqual(750);
      expect(location.y * 550).toBeGreaterThanOrEqual(45);
      expect(location.y * 550).toBeLessThanOrEqual(490);
    }
    for (let first = 0; first < locations.length; first += 1) {
      for (let second = first + 1; second < locations.length; second += 1) {
        const dx = (locations[first].x - locations[second].x) * 800;
        const dy = (locations[first].y - locations[second].y) * 550;
        expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(125);
      }
    }
  });

  it("gives all 18 residents a unique identity, valid usual location, and dialogue option", () => {
    expect(residents).toHaveLength(18);
    expect(new Set(residents.map(({ id }) => id)).size).toBe(residents.length);
    expect(new Set(residents.map(({ name }) => name)).size).toBe(residents.length);
    const locationIds = new Set(locations.map(({ id }) => id));
    for (const resident of residents) {
      expect(resident.name.trim().length).toBeGreaterThan(0);
      expect(resident.occupation.trim().length).toBeGreaterThan(0);
      expect(resident.personality.trim().length).toBeGreaterThan(0);
      expect(resident.basic_dialogue.trim().length).toBeGreaterThan(0);
      expect(locationIds.has(resident.usual_location_id)).toBe(true);
      expect(dialogueOptions.some((option) => option.resident_id === resident.id)).toBe(true);
    }
    expect(new Set(dialogueOptions.map(({ id }) => id)).size).toBe(dialogueOptions.length);
  });
});

describe("dynamic world clock, schedules, and public status", () => {
  it.each([
    [0, "night"],
    [299, "night"],
    [300, "morning"],
    [719, "morning"],
    [720, "afternoon"],
    [1019, "afternoon"],
    [1020, "evening"],
    [1259, "evening"],
    [1260, "night"],
    [1439, "night"],
  ])("maps minute %i to the %s period", (minutes, period) => {
    expect(getWorldPeriod(minutes)).toBe(period);
  });

  it("schedules every resident by period and moves them deterministically", () => {
    expect(NPC_SCHEDULES).toHaveLength(residents.length);
    expect(getResidentWorldStatus(7, 600)).toMatchObject({
      residentId: 7,
      period: "morning",
      locationId: 6,
      isAvailable: true,
    });
    expect(getResidentWorldStatus(7, 1080)).toMatchObject({
      residentId: 7,
      period: "evening",
      locationId: 5,
      isAvailable: true,
    });
    expect(getResidentWorldStatus(6, 300)).toMatchObject({
      locationId: 10,
      isAvailable: false,
    });
    expect(getResidentWorldStatus(6, 480)).toMatchObject({
      locationId: 10,
      isAvailable: true,
    });
    for (const schedule of NPC_SCHEDULES) {
      expect(Object.keys(schedule.periods)).toEqual(["morning", "afternoon", "evening", "night"]);
      Object.values(schedule.periods).forEach((entry) => {
        expect(locations.some((location) => location.id === entry.locationId)).toBe(true);
        expect(typeof entry.activity).toBe("string");
        expect(typeof entry.isAvailable).toBe("boolean");
      });
    }
  });

  it("exposes only current clock, resident presence, and business status through SQL", async () => {
    const state = createInitialGameState();
    state.day = 3;
    state.minutes = 1430;
    const databases = createDatabases(state);
    const clockBefore = await runPlayerSql(
      "SELECT day, minutes, time_text, period FROM world_clock",
      state,
      databases,
    );
    expect(clockBefore.result[0].values).toEqual([[3, 1430, "11:50 PM", "night"]]);
    const weatherBefore = await runPlayerSql(
      "SELECT weather_id, display_name, next_change_day, next_change_minutes FROM weather_status",
      state,
      databases,
    );
    expect(weatherBefore.result[0].values).toEqual([["SUNNY", "Sunny", 4, 0]]);
    const weatherActivities = await runPlayerSql(
      `SELECT location_name, weather_available
       FROM weather_activity_status
       ORDER BY location_id`,
      state,
      databases,
    );
    expect(weatherActivities.result[0].values).toEqual([
      ["Public Market", 1],
      ["Carinderia", 1],
      ["Rice Farm", 1],
      ["Barangay Health Center", 1],
    ]);

    const publicResidents = await runPlayerSql(
      "SELECT resident_id, name, location_name, activity, is_available FROM resident_status ORDER BY resident_id",
      state,
      databases,
    );
    expect(publicResidents.result[0].values).toHaveLength(18);
    expect(publicResidents.result[0].columns).toEqual([
      "resident_id", "name", "location_name", "activity", "is_available",
    ]);
    expect(await runPlayerSql(
      "SELECT business_name, operating_hours, status FROM business_status WHERE location_id = 10",
      state,
      databases,
    )).toMatchObject({ result: [{ values: [["Barangay Health Center", "08:00-17:00", "Closed"]] }] });
    await expect(runPlayerSql("SELECT illness_type FROM resident_status", state, databases))
      .rejects.toThrow("no such column: illness_type");
    await expect(runPlayerSql("SELECT * FROM npc_schedules", state, databases))
      .rejects.toThrow("no such table: npc_schedules");
    await expect(runPlayerSql(
      "UPDATE resident_status SET location_id = 1",
      state,
      databases,
    )).rejects.toThrow("Only SELECT");

    const traveled = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('TRAVEL', 2)",
      state,
      databases,
    );
    expect(traveled.state).toMatchObject({ day: 4, minutes: 10 });
    expect(databases.queryDb.exec("SELECT day, minutes, time_text, period FROM world_clock")[0].values)
      .toEqual([[4, 10, "12:10 AM", "night"]]);
    expect(databases.queryDb.exec(
      "SELECT location_id FROM resident_status WHERE resident_id = 1",
    )[0].values).toEqual([[13]]);
    expect(getWorldPeriodLabel(300)).toBe("Morning");
  });

  it("blocks only Rice Farm work in rain or storms and preserves indoor work and care", async () => {
    let farmState = createInitialGameState();
    farmState.day = 3;
    farmState.minutes = 720;
    farmState.weather = "STORMY";
    farmState.character.locationId = 8;
    farmState = resolveAction("ACCEPT_JOB", 3, farmState).state;
    const farmDatabases = createDatabases(farmState);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('WORK', 3)",
      farmState,
      farmDatabases,
    )).rejects.toThrow("Rice Farm field work is paused during rain and storms");
    expect(farmState).toMatchObject({
      day: 3,
      minutes: 720,
      character: { money: 500, energy: 100 },
      workSessions: [],
    });
    expect(farmDatabases.privateDb.exec("SELECT money FROM player_status")[0].values).toEqual([[500]]);
    expect(farmDatabases.privateDb.exec("SELECT COUNT(*) FROM wage_payments")[0].values).toEqual([[0]]);
    expect(farmDatabases.queryDb.exec(
      "SELECT weather_available FROM weather_activity_status WHERE location_id = 8",
    )[0].values).toEqual([[0]]);

    let carinderiaState = createInitialGameState();
    carinderiaState.day = 3;
    carinderiaState.minutes = 720;
    carinderiaState.weather = "STORMY";
    carinderiaState.character.locationId = 7;
    carinderiaState = resolveAction("ACCEPT_JOB", 2, carinderiaState).state;
    const carinderiaDatabases = createDatabases(carinderiaState);
    const work = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('WORK', 2)",
      carinderiaState,
      carinderiaDatabases,
    );
    expect(work.state.character.money).toBe(600);
    expect(work.state.weather).toBe("STORMY");

    let healthState = createInitialGameState();
    healthState.day = 3;
    healthState.minutes = 720;
    healthState.weather = "STORMY";
    healthState.character.locationId = 10;
    healthState.character.health = 60;
    const healthDatabases = createDatabases(healthState);
    const treatment = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('MEDICAL_TREATMENT', 1)",
      healthState,
      healthDatabases,
    );
    expect(treatment.state.character.health).toBeGreaterThan(60);
    expect(treatment.state.treatmentHistory).toHaveLength(1);
  });

  it("enforces business boundaries and requires a complete work session within hours", async () => {
    expect(isBusinessOpenAt(2, 299)).toBe(false);
    expect(isBusinessOpenAt(2, 300)).toBe(true);
    expect(isBusinessOpenAt(2, 1259)).toBe(true);
    expect(isBusinessOpenAt(2, 1260)).toBe(false);
    expect(isBusinessOpenAt(7, 600)).toBe(false);
    expect(isBusinessOpenAt(7, 660)).toBe(true);
    expect(isBusinessOpenAt(7, 840)).toBe(false);
    expect(isBusinessActionAvailable(6, "WORK", 900, 120)).toBe(true);
    expect(isBusinessActionAvailable(6, "WORK", 930, 120)).toBe(false);
    expect(getBusinessStatus(10, 480)).toMatchObject({ isOpen: true, status: "Open" });
    expect(getBusinessStatus(10, 1020)).toMatchObject({ isOpen: false, status: "Closed" });

    let state = createInitialGameState();
    for (const locationId of [2, 5, 6]) state = resolveAction("TRAVEL", locationId, state).state;
    state = resolveAction("ACCEPT_JOB", 1, state).state;
    state.minutes = 930;
    const databases = createDatabases(state);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('WORK', 1)",
      state,
      databases,
    )).rejects.toThrow("not operating for the full work session");
    expect(state.character.money).toBe(500);
    expect(state.workSessions).toHaveLength(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM wage_payments")[0].values[0][0]).toBe(0);
  });

  it("rejects store and treatment actions while their businesses are closed without changing state", async () => {
    let storeState = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    storeState.minutes = 1260;
    const storeDatabases = createDatabases(storeState);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('BUY_ITEM', 1)",
      storeState,
      storeDatabases,
    )).rejects.toThrow("Sari-Sari Store is closed");
    expect(storeState.character.money).toBe(500);
    expect(storeState.inventory).toEqual([]);
    expect(storeDatabases.privateDb.exec("SELECT stock FROM store_inventory WHERE product_id = 1")[0].values)
      .toEqual([[30]]);

    let healthState = createInitialGameState();
    for (const locationId of [2, 3, 10]) {
      healthState = resolveAction("TRAVEL", locationId, healthState).state;
    }
    healthState.minutes = 1020;
    healthState.character.health = 60;
    const healthDatabases = createDatabases(healthState);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('MEDICAL_TREATMENT', 1)",
      healthState,
      healthDatabases,
    )).rejects.toThrow("Barangay Health Center is closed");
    expect(healthState.character).toMatchObject({ health: 60, money: 500 });
    expect(healthState.treatmentHistory).toEqual([]);
    expect(healthDatabases.privateDb.exec("SELECT COUNT(*) FROM treatment_history")[0].values[0][0]).toBe(0);
  });

  it("requires the scheduled resident to be present and closes a conversation when they leave", async () => {
    const staleMaria = createInitialGameState();
    staleMaria.character.locationId = 2;
    staleMaria.minutes = 1260;
    staleMaria.activeConversation = 1;
    const staleDatabases = createDatabases(staleMaria);
    expect((await runPlayerSql("SELECT id FROM dialogue_options", staleMaria, staleDatabases))
      .result[0].values).toEqual([]);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('DIALOGUE', 7)",
      staleMaria,
      staleDatabases,
    )).rejects.toThrow("no longer available here");

    const state = createInitialGameState();
    state.character.locationId = 6;
    state.minutes = 1015;
    const databases = createDatabases(state);
    const talk = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('TALK', 7)",
      state,
      databases,
    );
    expect(talk.state.minutes).toBe(1020);
    expect(talk.state.activeConversation).toBeNull();
    expect(databases.queryDb.exec("SELECT COUNT(*) FROM dialogue_options")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec(
      "SELECT location_id FROM resident_status WHERE resident_id = 7",
    )[0].values).toEqual([[5]]);

    const wrongLocation = { ...state, minutes: 1080 };
    expect(() => resolveAction("TALK", 7, wrongLocation)).toThrow("Rosa is at Barangay Plaza right now");
  });
});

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

  it("accepts bounded quantities only for EAT_ITEM while retaining one-item syntax", async () => {
    const ast = await parseSingleStatement(
      "INSERT INTO player_actions (action_type, target_id, quantity) VALUES ('EAT_ITEM', 4, 2)",
    );
    expect(parseValidatedAction(ast)).toEqual({ actionType: "EAT_ITEM", targetId: 4, quantity: 2 });
    const oneItem = await parseSingleStatement(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('EAT_ITEM', 4)",
    );
    expect(parseValidatedAction(oneItem)).toEqual({ actionType: "EAT_ITEM", targetId: 4 });

    for (const statement of [
      "INSERT INTO player_actions (action_type, target_id, quantity) VALUES ('EAT_ITEM', 4, 0)",
      "INSERT INTO player_actions (action_type, target_id, quantity) VALUES ('EAT_ITEM', 4, 1.5)",
      `INSERT INTO player_actions (action_type, target_id, quantity) VALUES ('EAT_ITEM', 4, ${MAX_EAT_QUANTITY + 1})`,
      "INSERT INTO player_actions (action_type, target_id, quantity) VALUES ('BUY_ITEM', 4, 2)",
    ]) {
      const invalid = await parseSingleStatement(statement);
      expect(() => parseValidatedAction(invalid)).toThrow();
    }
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
            [6, "Public Market"],
            [7, "Carinderia"],
            [8, "Rice Farm"],
            [9, "Transport Terminal"],
            [10, "Barangay Health Center"],
            [11, "Riverside"],
            [12, "Church"],
            [13, "Residential Area"],
            [14, "Internet Café"],
            [15, "Boarding House"],
          ],
        }],
      });
    await expect(runPlayerSql("SELECT money, location_id FROM player_status;", state, databases))
      .resolves.toMatchObject({ result: [{ values: [[500, 1]] }] });
    await expect(runPlayerSql("SELECT * FROM players;", state, databases))
      .rejects.toThrow("no such table: players");
    await expect(runPlayerSql("SELECT * FROM jobs;", state, databases))
      .rejects.toThrow("no such table: jobs");
    await expect(runPlayerSql("SELECT * FROM employment_history;", state, databases))
      .rejects.toThrow("no such table: employment_history");
    await expect(runPlayerSql("SELECT * FROM wage_payments;", state, databases))
      .rejects.toThrow("no such table: wage_payments");
    await expect(runPlayerSql("SELECT * FROM missing_table;", state, databases))
      .rejects.toThrow("no such table: missing_table");
    expect(databases.privateDb.exec("PRAGMA foreign_key_check")).toEqual([]);
    expect(databases.queryDb.exec("PRAGMA query_only")[0].values[0][0]).toBe(1);
  });

  it.each([
    "UPDATE player_status SET money = 0",
    "INSERT INTO residents VALUES (2, 'Intruder', 'None', 'None', 1, 'Hi')",
    "DELETE FROM locations",
    "UPDATE available_jobs SET wage_per_session = 1",
  ])("rejects unauthorized write: %s", async (statement) => {
    const databases = createDatabases();
    await expect(runPlayerSql(statement, createInitialGameState(), databases))
      .rejects.toThrow("Only SELECT queries and validated player_actions are allowed.");
    expect(databases.queryDb.exec("SELECT COUNT(*) FROM locations")[0].values[0][0]).toBe(15);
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
    expect((await query("SELECT id FROM dialogue_options ORDER BY id")).result[0].values).toEqual([[1], [2], [7]]);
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

  it("exposes safe store stock and player inventory while keeping economic tables private", async () => {
    const state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    const databases = createDatabases(state);
    await expect(runPlayerSql(
      "SELECT product_id, product_name, price, stock FROM shop_inventory ORDER BY product_id",
      state,
      databases,
    )).resolves.toMatchObject({
      result: [{
        columns: ["product_id", "product_name", "price", "stock"],
        values: [
          [1, "Bottled Water", 15, 30],
          [2, "Canned Sardines", 25, 20],
          [3, "Rice (1 kg)", 55, 15],
          [4, "Bread", 12, 20],
          [5, "Instant Noodles", 18, 25],
        ],
      }],
    });
    await expect(runPlayerSql("SELECT item_name, quantity FROM inventory", state, databases))
      .resolves.toMatchObject({ result: [{ columns: ["item_name", "quantity"], values: [] }] });
    await expect(runPlayerSql("SELECT * FROM store_products", state, databases))
      .rejects.toThrow("no such table: store_products");
    await expect(runPlayerSql("SELECT * FROM purchase_history", state, databases))
      .rejects.toThrow("no such table: purchase_history");
    await expect(runPlayerSql("SELECT * FROM selling_history", state, databases))
      .rejects.toThrow("no such table: selling_history");
  });

  it("exposes the job board without exposing protected employment records", async () => {
    const state = createInitialGameState();
    const databases = createDatabases(state);
    await expect(runPlayerSql(
      "SELECT job_id, job_name, location_name, wage_per_session FROM available_jobs ORDER BY job_id",
      state,
      databases,
    )).resolves.toMatchObject({
      result: [{
        columns: ["job_id", "job_name", "location_name", "wage_per_session"],
        values: [
          [1, "Market Helper", "Public Market", 120],
          [2, "Carinderia Assistant", "Carinderia", 100],
          [3, "Farm Worker", "Rice Farm", 150],
          [4, "Tricycle Assistant", "Transport Terminal", 100],
        ],
      }],
    });
    for (const table of [
      "jobs",
      "job_requirements",
      "player_employment",
      "work_sessions",
      "wage_payments",
      "medical_treatments",
      "treatment_history",
      "player_illness",
    ]) {
      await expect(runPlayerSql(`SELECT * FROM ${table}`, state, databases))
        .rejects.toThrow(`no such table: ${table}`);
    }
  });

  it("shows food values and consumes one owned food item atomically", async () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    state = resolveAction("BUY_ITEM", 4, state).state;
    const databases = createDatabases(state);
    await expect(runPlayerSql(
      "SELECT product_id, product_name, hunger_restore FROM food_items ORDER BY product_id",
      state,
      databases,
    )).resolves.toMatchObject({
      result: [{
        values: [
          [2, "Canned Sardines", 40],
          [3, "Rice (1 kg)", 55],
          [4, "Bread", 24],
          [5, "Instant Noodles", 30],
        ],
      }],
    });
    await expect(runPlayerSql("SELECT * FROM food_consumption_history", state, databases))
      .rejects.toThrow("no such table: food_consumption_history");

    const response = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('EAT_ITEM', 4)",
      state,
      databases,
    );
    expect(response).toMatchObject({
      kind: "action",
      actionType: "EAT_ITEM",
      state: {
        character: { money: 488, hunger: 0 },
        inventory: [],
        foodConsumptions: [{
          id: 1,
          productId: 4,
          quantity: 1,
          hungerBefore: 2,
          hungerAfter: 0,
          hungerRestored: 2,
        }],
      },
    });
    expect(databases.privateDb.exec("SELECT product_id, quantity FROM food_consumption_history")[0].values)
      .toEqual([[4, 1]]);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM inventory")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec("SELECT hunger FROM player_status")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec("SELECT COUNT(*) FROM inventory")[0].values[0][0]).toBe(0);
  });

  it("consumes a validated quantity of food in one atomic action", async () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    state = resolveAction("BUY_ITEM", 4, state).state;
    state = resolveAction("BUY_ITEM", 4, state).state;
    state.character.hunger = 60;
    const databases = createDatabases(state);

    const response = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id, quantity) VALUES ('EAT_ITEM', 4, 2)",
      state,
      databases,
    );

    expect(response.state).toMatchObject({
      character: { money: 476, hunger: 13 },
      inventory: [],
      foodConsumptions: [{
        id: 1,
        productId: 4,
        quantity: 2,
        hungerBefore: 61,
        hungerAfter: 13,
        hungerRestored: 48,
      }],
    });
    expect(databases.privateDb.exec("SELECT quantity FROM food_consumption_history")[0].values)
      .toEqual([[2]]);
    expect(databases.privateDb.exec("SELECT quantity FROM player_actions")[0].values).toEqual([[2]]);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM inventory")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec("SELECT hunger FROM player_status")[0].values[0][0]).toBe(13);
  });

  it("rejects eating more than owned and rejects non-food without partial state changes", async () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    state = resolveAction("BUY_ITEM", 4, state).state;
    const databases = createDatabases(state);
    const before = structuredClone(state);

    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id, quantity) VALUES ('EAT_ITEM', 4, 2)",
      state,
      databases,
    )).rejects.toThrow("cannot eat 2");
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('EAT_ITEM', 1)",
      state,
      databases,
    )).rejects.toThrow("not food");
    expect(state).toEqual(before);
    expect(databases.privateDb.exec("SELECT quantity FROM inventory WHERE product_id = 4")[0].values)
      .toEqual([[1]]);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM food_consumption_history")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM player_actions")[0].values[0][0]).toBe(0);
  });

  it("rejects unavailable food without changing state or projected data", async () => {
    const state = createInitialGameState();
    const databases = createDatabases(state);
    const before = structuredClone(state);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('EAT_ITEM', 4)",
      state,
      databases,
    )).rejects.toThrow("do not have Bread");
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('EAT_ITEM', 99)",
      state,
      databases,
    )).rejects.toThrow("not food");
    expect(state).toEqual(before);
    expect(databases.privateDb.exec("SELECT hunger FROM player_status")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM food_consumption_history")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM player_actions")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec("SELECT minutes FROM player_status")[0].values[0][0]).toBe(480);
  });

  it("rolls back eating and time when consumption history cannot commit", async () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    state = resolveAction("BUY_ITEM", 4, state).state;
    const databases = createDatabases(state);
    databases.privateDb.run(`CREATE TRIGGER reject_consumption BEFORE INSERT ON food_consumption_history
      BEGIN SELECT RAISE(ABORT, 'forced food-history failure'); END`);

    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('EAT_ITEM', 4)",
      state,
      databases,
    )).rejects.toThrow("no changes were saved");
    expect(databases.privateDb.exec("SELECT hunger, money FROM player_status")[0].values[0]).toEqual([2, 488]);
    expect(databases.privateDb.exec("SELECT quantity FROM inventory WHERE product_id = 4")[0].values[0][0]).toBe(1);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM food_consumption_history")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec("SELECT hunger, minutes FROM player_status")[0].values[0]).toEqual([2, 500]);
    expect(state.character.hunger).toBe(2);
    expect(state.inventory[0].quantity).toBe(1);
  });

  it("sleeps at home, restores needs, and persists an overnight time transition", async () => {
    const state = createInitialGameState();
    state.day = 1;
    state.minutes = 1300;
    state.character.energy = 50;
    state.character.health = 96;
    state.character.hunger = 10;
    const databases = createDatabases(state);
    const response = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('SLEEP', 1)",
      state,
      databases,
    );
    expect(response).toMatchObject({
      state: {
        day: 2,
        minutes: 340,
        character: { energy: 100, hunger: 58, health: 100 },
        sleepSessions: [{
          id: 1,
          startDay: 1,
          startMinutes: 1300,
          endDay: 2,
          endMinutes: 340,
          durationMinutes: 480,
          energyBefore: 50,
          energyAfter: 100,
        }],
      },
    });
    expect(databases.privateDb.exec("SELECT duration_minutes FROM sleep_history")[0].values[0][0]).toBe(480);
    expect(databases.queryDb.exec("SELECT day, minutes, energy FROM player_status")[0].values[0])
      .toEqual([2, 340, 100]);
    expect(databases.queryDb.exec("SELECT location_id, location_name, cost_pesos FROM rest_locations")[0].values)
      .toEqual([
        [1, "Player's House", 0],
        [15, "Boarding House", 30],
      ]);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('SLEEP', 10)",
      response.state,
      databases,
    )).rejects.toThrow("not an approved place to sleep");
    expect(() => resolveAction("SLEEP", 1, response.state)).toThrow("fully rested");
  });

  it("supports paid boarding-house sleep and rejects it without money atomically", async () => {
    const state = createInitialGameState();
    state.character.locationId = 15;
    state.character.energy = 50;
    const databases = createDatabases(state);
    const response = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('SLEEP', 15)",
      state,
      databases,
    );
    expect(response.state).toMatchObject({
      character: { locationId: 15, money: 470, energy: 100 },
      sleepSessions: [{ locationId: 15, costPesos: 30 }],
    });
    expect(databases.privateDb.exec("SELECT location_id, cost_pesos FROM sleep_history")[0].values)
      .toEqual([[15, 30]]);
    expect(() => resolveAction("SLEEP", 15, response.state)).toThrow("fully rested");
    expect(response.state.character.money).toBe(470);

    const poorState = createInitialGameState();
    poorState.character.locationId = 15;
    poorState.character.energy = 50;
    poorState.character.money = 20;
    const poorDatabases = createDatabases(poorState);
    const before = structuredClone(poorState);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('SLEEP', 15)",
      poorState,
      poorDatabases,
    )).rejects.toThrow("need ₱30");
    expect(poorState).toEqual(before);
    expect(poorDatabases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(20);
  });

  it("integrates Nurse Liza and atomically pays for Health Center treatment", async () => {
    let state = createInitialGameState();
    for (const locationId of [2, 3, 10]) {
      state = resolveAction("TRAVEL", locationId, state).state;
    }
    state = resolveAction("TALK", 6, state).state;
    state.character.health = 70;
    state.character.energy = 68;
    state.illness = {
      type: "exhaustion_fever",
      severity: "mild",
      startedDay: 1,
      startedMinutes: 480,
      durationMinutes: 720,
      remainingMinutes: 600,
    };
    const databases = createDatabases(state);

    await expect(runPlayerSql(
      "SELECT treatment_id, treatment_name, cost_pesos FROM available_treatments",
      state,
      databases,
    )).resolves.toMatchObject({
      result: [{ values: [[1, "Health Center treatment", 55]] }],
    });
    await expect(runPlayerSql(
      "SELECT * FROM treatment_history",
      state,
      databases,
    )).rejects.toThrow("no such table: treatment_history");
    const dialogue = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('DIALOGUE', 8)",
      state,
      databases,
    );
    expect(dialogue.message).toContain("Nurse Liza");
    state = dialogue.state;

    const treatment = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('MEDICAL_TREATMENT', 1)",
      state,
      databases,
    );
    expect(treatment.state).toMatchObject({
      character: { health: 100, energy: 100, money: 445 },
      illness: null,
      treatmentHistory: [{
        id: 1,
        treatmentId: 1,
        locationId: 10,
        costPesos: 55,
        healthBefore: 70,
        healthAfter: 100,
        energyBefore: 65,
        energyAfter: 100,
        illnessTypeBefore: "exhaustion_fever",
      }],
    });
    expect(databases.privateDb.exec(
      "SELECT cost_pesos, illness_type_before FROM treatment_history",
    )[0].values).toEqual([[55, "exhaustion_fever"]]);
    expect(databases.queryDb.exec("SELECT money, health, energy, illness_type FROM player_status")[0].values[0])
      .toEqual([445, 100, 100, null]);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('MEDICAL_TREATMENT', 1)",
      treatment.state,
      databases,
    )).rejects.toThrow("do not need medical treatment");
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM treatment_history")[0].values[0][0]).toBe(1);
    expect(databases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(445);
  });

  it("rejects treatment away from the Health Center and when funds are insufficient", async () => {
    let state = createInitialGameState();
    state.character.health = 60;
    const databases = createDatabases(state);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('MEDICAL_TREATMENT', 1)",
      state,
      databases,
    )).rejects.toThrow("available at the Barangay Health Center");
    expect(state.character.money).toBe(500);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM treatment_history")[0].values[0][0]).toBe(0);

    state = resolveAction("TRAVEL", 2, state).state;
    state = resolveAction("TRAVEL", 3, state).state;
    state = resolveAction("TRAVEL", 10, state).state;
    state.character.money = 40;
    const poorDatabases = createDatabases(state);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('MEDICAL_TREATMENT', 1)",
      state,
      poorDatabases,
    )).rejects.toThrow("need ₱55");
    expect(state.character.money).toBe(40);
    expect(poorDatabases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(40);
    expect(poorDatabases.privateDb.exec("SELECT COUNT(*) FROM treatment_history")[0].values[0][0]).toBe(0);
    expect(poorDatabases.privateDb.exec("SELECT minutes FROM game_clock")[0].values[0][0]).toBe(state.minutes);
  });

  it("rolls back treatment money and recovery when the protected history cannot commit", async () => {
    let state = createInitialGameState();
    for (const locationId of [2, 3, 10]) {
      state = resolveAction("TRAVEL", locationId, state).state;
    }
    state.character.health = 70;
    state.character.energy = 40;
    state.illness = {
      type: "exhaustion_fever",
      severity: "mild",
      startedDay: 1,
      startedMinutes: 480,
      durationMinutes: 720,
      remainingMinutes: 660,
    };
    const databases = createDatabases(state);
    databases.privateDb.run(`CREATE TRIGGER reject_treatment BEFORE INSERT ON treatment_history
      BEGIN SELECT RAISE(ABORT, 'forced treatment-history failure'); END`);

    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('MEDICAL_TREATMENT', 1)",
      state,
      databases,
    )).rejects.toThrow("no changes were saved");
    expect(databases.privateDb.exec("SELECT health, energy, money FROM player_status")[0].values[0])
      .toEqual([70, 40, 500]);
    expect(databases.privateDb.exec("SELECT illness_type FROM player_illness")[0].values[0][0])
      .toBe("exhaustion_fever");
    expect(databases.queryDb.exec("SELECT health, energy, money, illness_type FROM player_status")[0].values[0])
      .toEqual([70, 40, 500, "exhaustion_fever"]);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM treatment_history")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM player_actions")[0].values[0][0]).toBe(0);
  });

  it("accepts a job and pays exactly once for each committed SQL work session", async () => {
    let state = createInitialGameState();
    const databases = createDatabases(state);
    const action = async (type, targetId) => {
      const response = await runPlayerSql(
        `INSERT INTO player_actions (action_type, target_id) VALUES ('${type}', ${targetId})`,
        state,
        databases,
      );
      state = response.state;
      return response;
    };

    await action("TRAVEL", 6);
    const accepted = await action("ACCEPT_JOB", 1);
    expect(accepted).toMatchObject({
      kind: "action",
      actionType: "ACCEPT_JOB",
      state: {
        currentEmployment: { employmentId: 1, jobId: 1 },
        employmentHistory: [{ id: 1, jobId: 1, endDay: null, endMinutes: null }],
      },
    });
    const firstSession = await action("WORK", 1);
    expect(firstSession).toMatchObject({
      kind: "action",
      actionType: "WORK",
      state: {
        character: { money: 620, energy: 75, hunger: 14, locationId: 6 },
        minutes: 620,
        workSessions: [{
          id: 1,
          employmentId: 1,
          jobId: 1,
          day: 1,
          startMinutes: 500,
          endMinutes: 620,
          wagePesos: 120,
        }],
      },
    });
    expect(databases.privateDb.exec("SELECT amount_pesos FROM wage_payments")[0].values).toEqual([[120]]);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM work_sessions")[0].values[0][0]).toBe(1);
    expect(databases.queryDb.exec("SELECT money, energy, hunger, minutes FROM player_status")[0].values[0])
      .toEqual([620, 75, 14, 620]);

    await action("WORK", 1);
    expect(state.character.money).toBe(740);
    expect(state.workSessions).toHaveLength(2);
    expect(databases.privateDb.exec(
      "SELECT work_session_id, amount_pesos FROM wage_payments ORDER BY work_session_id",
    )[0].values).toEqual([[1, 120], [2, 120]]);
  });

  it("rolls back a work session and wage when protected payment persistence fails", async () => {
    let state = resolveAction("TRAVEL", 6, createInitialGameState()).state;
    state = resolveAction("ACCEPT_JOB", 1, state).state;
    const databases = createDatabases(state);
    databases.privateDb.run(`CREATE TRIGGER reject_wage BEFORE INSERT ON wage_payments
      BEGIN SELECT RAISE(ABORT, 'forced wage failure'); END`);

    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('WORK', 1)",
      state,
      databases,
    )).rejects.toThrow("no changes were saved");
    expect(databases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(500);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM work_sessions")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM wage_payments")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM player_actions")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec("SELECT money, minutes FROM player_status")[0].values[0]).toEqual([500, 500]);
  });

  it("buys and sells one store product through the validated SQL action path", async () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    const databases = createDatabases(state);
    const buy = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('BUY_ITEM', 1)",
      state,
      databases,
    );
    expect(buy).toMatchObject({
      kind: "action",
      actionType: "BUY_ITEM",
      state: {
        character: { money: 485, locationId: 2 },
        inventory: [{ item_name: "Bottled Water", quantity: 1, product_id: 1 }],
      },
    });
    state = buy.state;
    expect(state.storeInventory.find((entry) => entry.productId === 1).stock).toBe(29);
    expect(databases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(485);
    expect(databases.privateDb.exec("SELECT stock FROM store_inventory WHERE product_id = 1")[0].values[0][0]).toBe(29);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM purchase_history")[0].values[0][0]).toBe(1);
    expect(databases.queryDb.exec("SELECT stock FROM shop_inventory WHERE product_id = 1")[0].values[0][0]).toBe(29);
    expect(databases.queryDb.exec("SELECT quantity FROM inventory WHERE item_name = 'Bottled Water'")[0].values[0][0]).toBe(1);

    const sale = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('SELL_ITEM', 1)",
      state,
      databases,
    );
    expect(sale).toMatchObject({
      kind: "action",
      actionType: "SELL_ITEM",
      state: {
        character: { money: 492, locationId: 2 },
        inventory: [],
      },
    });
    expect(sale.state.storeInventory.find((entry) => entry.productId === 1).stock).toBe(30);
    expect(databases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(492);
    expect(databases.privateDb.exec("SELECT stock FROM store_inventory WHERE product_id = 1")[0].values[0][0]).toBe(30);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM selling_history")[0].values[0][0]).toBe(1);
    expect(databases.queryDb.exec("SELECT COUNT(*) FROM inventory")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec("SELECT entry_type FROM conversation_history ORDER BY id")[0].values).toEqual([
      ["STORE"],
      ["STORE"],
    ]);
  });

  it("rejects quantity columns, unavailable products, and transactions outside the store", async () => {
    const state = createInitialGameState();
    const databases = createDatabases(state);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id, quantity) VALUES ('BUY_ITEM', 1, 2)",
      state,
      databases,
    )).rejects.toThrow("Only EAT_ITEM supports a quantity.");
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('BUY_ITEM', 1)",
      state,
      databases,
    )).rejects.toThrow("only at Aling Maria");
    const atStore = resolveAction("TRAVEL", 2, state).state;
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('BUY_ITEM', 99)",
      atStore,
      databases,
    )).rejects.toThrow("product does not exist");
    expect(databases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(500);
    expect(databases.privateDb.exec("SELECT stock FROM store_inventory WHERE product_id = 1")[0].values[0][0]).toBe(30);
  });

  it.each([
    ["insufficient money", (state) => { state.character.money = 10; }, "BUY_ITEM", 4, "need ₱12"],
    ["out of stock", (state) => { state.storeInventory[0].stock = 0; }, "BUY_ITEM", 1, "out of stock"],
    ["missing inventory", () => {}, "SELL_ITEM", 1, "buy back"],
  ])("does not mutate economic state after %s", async (_name, prepare, actionType, targetId, message) => {
    const state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    prepare(state);
    const databases = createDatabases(state);
    const beforeMoney = databases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0];
    const beforeStock = databases.privateDb.exec("SELECT stock FROM store_inventory ORDER BY product_id")[0].values;
    await expect(runPlayerSql(
      `INSERT INTO player_actions (action_type, target_id) VALUES ('${actionType}', ${targetId})`,
      state,
      databases,
    )).rejects.toThrow(message);
    expect(databases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(beforeMoney);
    expect(databases.privateDb.exec("SELECT stock FROM store_inventory ORDER BY product_id")[0].values).toEqual(beforeStock);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM inventory")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM purchase_history")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM selling_history")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM player_actions")[0].values[0][0]).toBe(0);
  });

  it("rolls back money, stock, inventory, and history when a purchase cannot commit", async () => {
    const state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    const databases = createDatabases(state);
    databases.privateDb.run(`CREATE TRIGGER reject_purchase BEFORE INSERT ON purchase_history
      BEGIN SELECT RAISE(ABORT, 'forced purchase failure'); END`);

    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('BUY_ITEM', 1)",
      state,
      databases,
    )).rejects.toThrow("no changes were saved");
    expect(databases.privateDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(500);
    expect(databases.privateDb.exec("SELECT stock FROM store_inventory WHERE product_id = 1")[0].values[0][0]).toBe(30);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM inventory")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM purchase_history")[0].values[0][0]).toBe(0);
    expect(databases.privateDb.exec("SELECT COUNT(*) FROM player_actions")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec("SELECT money FROM player_status")[0].values[0][0]).toBe(500);
    expect(databases.queryDb.exec("SELECT stock FROM shop_inventory WHERE product_id = 1")[0].values[0][0]).toBe(30);
    expect(databases.queryDb.exec("SELECT COUNT(*) FROM inventory")[0].values[0][0]).toBe(0);
    expect(databases.queryDb.exec("PRAGMA query_only")[0].values[0][0]).toBe(1);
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
    expect(() => resolveAction("TALK", 1, state)).toThrow("at Sari-Sari Store right now");
    const atStore = { ...state, character: { ...state.character, locationId: 2 } };
    const mariaTalk = resolveAction("TALK", 1, atStore).state;
    expect(() => resolveAction("DIALOGUE", 4, mariaTalk)).toThrow("offers that dialogue option");
    expect(() => resolveAction("DIALOGUE", 999, mariaTalk)).toThrow("does not exist");
  });

  it("travels through new places and exposes only the present resident's dialogue", async () => {
    let state = createInitialGameState();
    for (const locationId of [11, 12, 2, 1, 13, 6, 5, 8, 15, 14]) {
      state = resolveAction("TRAVEL", locationId, state).state;
    }
    expect(state.character.locationId).toBe(14);
    expect(() => resolveAction("TRAVEL", 9, state)).toThrow("not connected");
    const databases = createDatabases(state);
    const publicResidents = await runPlayerSql(
      "SELECT id, name, location_id FROM residents",
      state,
      databases,
    );
    expect(publicResidents.result[0].values).toEqual([[14, "Emil", 14]]);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('TALK', 15)",
      state,
      databases,
    )).rejects.toThrow("at Boarding House right now");

    const greeting = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('TALK', 14)",
      state,
      databases,
    );
    expect(greeting.message).toContain("Emil:");
    const options = await runPlayerSql("SELECT id, prompt FROM dialogue_options", greeting.state, databases);
    expect(options.result[0].values).toEqual([[16, "Ask Emil about the café"]]);
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('DIALOGUE', 17)",
      greeting.state,
      databases,
    )).rejects.toThrow("offers that dialogue option");
    const response = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('DIALOGUE', 16)",
      greeting.state,
      databases,
    );
    expect(response.message).toContain("this café is a place to talk");
  });

  it("supports Maria's store information through her existing dialogue flow", () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    const welcome = resolveAction("TALK", 1, state);
    expect(welcome.message).toContain("everyday essentials for sale");
    state = welcome.state;
    const storeInformation = resolveAction("DIALOGUE", 7, state);
    expect(storeInformation.message).toContain("half price");
    expect(storeInformation.state.conversationHistory.at(-1).type).toBe("DIALOGUE");
  });

  it("limits ordinary relationship gains to once per day and enforces personal dialogue gates", () => {
    let state = createInitialGameState();
    state.character.locationId = 2;
    state = resolveAction("TALK", 1, state).state;
    expect(state.relationships[0]).toMatchObject({ score: 1, trust: 1, lastRelationshipGainDay: 1 });
    state = resolveAction("TALK", 1, state).state;
    expect(state.relationships[0]).toMatchObject({ score: 1, trust: 1 });
    expect(() => resolveAction("DIALOGUE", 21, state)).toThrow("closer relationship");

    state.day = 2;
    state = resolveAction("TALK", 1, state).state;
    expect(state.relationships[0]).toMatchObject({ score: 2, trust: 2, lastRelationshipGainDay: 2 });

    const trustedState = {
      ...state,
      relationships: state.relationships.map((relationship) => relationship.residentId === 1
        ? { ...relationship, score: 10, friendshipStatus: "Acquaintance" }
        : relationship),
    };
    expect(() => resolveAction("DIALOGUE", 21, trustedState)).not.toThrow();
  });

  it("uses validated SQL actions for gossip and exposes only safe discovered social data", async () => {
    let state = createInitialGameState();
    const databases = createDatabases(state);
    for (const locationId of [2, 3]) {
      const travel = await runPlayerSql(
        `INSERT INTO player_actions (action_type, target_id) VALUES ('TRAVEL', ${locationId})`,
        state,
        databases,
      );
      state = travel.state;
    }

    const available = await runPlayerSql(
      "SELECT gossip_id, title, source_name, reliability, discovery_status FROM available_gossip",
      state,
      databases,
    );
    expect(available.result[0].values).toContainEqual([
      4,
      "Niko's community notices",
      "Kapitan Ramon",
      "HIGH",
      "unknown",
    ]);
    expect(available.result[0].columns).not.toContain("content");
    await expect(runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('LISTEN_GOSSIP', 4)",
      state,
      databases,
    )).rejects.toThrow("Talk to Kapitan Ramon");

    const talk = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('TALK', 3)",
      state,
      databases,
    );
    state = talk.state;
    const listen = await runPlayerSql(
      "INSERT INTO player_actions (action_type, target_id) VALUES ('LISTEN_GOSSIP', 4)",
      state,
      databases,
    );
    state = listen.state;
    expect(listen.message).toContain("duplicate copies of public community notices");
    expect(state.gossipDiscoveries).toMatchObject([{ gossipId: 4, status: "heard" }]);

    const heard = await runPlayerSql(
      "SELECT gossip_id, content, verification_status FROM my_gossip",
      state,
      databases,
    );
    expect(heard.result[0].values[0]).toEqual([
      4,
      GOSSIP_CATALOG.find((gossip) => gossip.id === 4).content,
      "heard",
    ]);
    const relationships = await runPlayerSql(
      "SELECT resident_id, name FROM my_relationships ORDER BY resident_id",
      state,
      databases,
    );
    expect(relationships.result[0].values.map(([id]) => id)).toEqual([3]);
    await expect(runPlayerSql("SELECT * FROM gossip_catalog", state, databases))
      .rejects.toThrow("no such table");
  });

  it("requires the rumor source, a present verifier, and configured evidence location", () => {
    let state = createInitialGameState();
    state.character.locationId = 9;
    state.minutes = 1080;
    state = resolveAction("TALK", 10, state).state;
    expect(() => resolveAction("LISTEN_GOSSIP", 3, state)).toThrow("Talk to Emil");
    state = resolveAction("LISTEN_GOSSIP", 1, state).state;
    expect(() => resolveAction("ASK_ABOUT", 1, state)).toThrow("has no information");
    state = resolveAction("TRAVEL", 8, state).state;
    state = resolveAction("TRAVEL", 5, state).state;
    state = resolveAction("TALK", 5, state).state;
    state = resolveAction("ASK_ABOUT", 1, state).state;
    expect(state.gossipDiscoveries[0]).toMatchObject({ status: "questioned", questionedBy: [5] });
    expect(() => resolveAction("INVESTIGATE_GOSSIP", 1, state)).toThrow("Riverside");
    state = resolveAction("TRAVEL", 2, state).state;
    state = resolveAction("TRAVEL", 1, state).state;
    state = resolveAction("TRAVEL", 11, state).state;
    state = resolveAction("INVESTIGATE_GOSSIP", 1, state).state;
    expect(state.gossipDiscoveries[0].status).toBe("disproven");
  });

  it("keeps quest-gated gossip hidden until accepted and verifies it from a discovered clue", () => {
    let state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    state = resolveAction("TALK", 1, state).state;
    expect(() => resolveAction("LISTEN_GOSSIP", 5, state)).toThrow("Accept Aling Maria's request");

    state = resolveAction("ACCEPT_QUEST", 1, state).state;
    state = resolveAction("DIALOGUE", 1, state).state;
    state = resolveAction("LISTEN_GOSSIP", 5, state).state;
    expect(state.gossipDiscoveries[0].status).toBe("heard");
    state = resolveAction("TRAVEL", 5, state).state;
    expect(state.discoveries.clueIds).toContain(1);
    expect(state.gossipDiscoveries[0].status).toBe("verified");
  });

  it("validates job acceptance, workplace, active employment, and leaving", () => {
    let state = createInitialGameState();
    expect(() => resolveAction("ACCEPT_JOB", 1, state)).toThrow("Accept Market Helper at its workplace");
    expect(() => resolveAction("ACCEPT_JOB", 99, state)).toThrow("job does not exist");
    expect(() => resolveAction("WORK", 1, state)).toThrow("Accept a job before working");
    expect(() => resolveAction("LEAVE_JOB", 1, state)).toThrow("Accept a job before working");

    state = resolveAction("TRAVEL", 6, state).state;
    state = resolveAction("ACCEPT_JOB", 1, state).state;
    expect(() => resolveAction("ACCEPT_JOB", 2, state)).toThrow("Leave your current job");
    expect(() => resolveAction("WORK", 2, state)).toThrow("does not match your current employment");
    state = resolveAction("TRAVEL", 1, state).state;
    expect(() => resolveAction("WORK", 1, state)).toThrow("assigned workplace");
    state = resolveAction("LEAVE_JOB", 1, state).state;
    expect(state.currentEmployment).toBeNull();
    expect(state.employmentHistory[0]).toMatchObject({ jobId: 1, endDay: 1 });
    expect(() => resolveAction("WORK", 1, state)).toThrow("Accept a job before working");
  });

  it("enforces work energy, shift, and daily session limits", () => {
    let state = resolveAction("TRAVEL", 6, createInitialGameState()).state;
    state = resolveAction("ACCEPT_JOB", 1, state).state;

    const tired = structuredClone(state);
    tired.character.energy = 19;
    expect(() => resolveAction("WORK", 1, tired)).toThrow("at least 20 energy");

    const late = structuredClone(state);
    late.minutes = 17 * 60;
    expect(() => resolveAction("WORK", 1, late)).toThrow("finish within");

    for (let index = 0; index < 4; index += 1) {
      state = resolveAction("WORK", 1, state).state;
    }
    expect(state.workSessions).toHaveLength(4);
    expect(state.character.money).toBe(980);
    expect(state.character.energy).toBe(15);
    expect(() => resolveAction("WORK", 1, state)).toThrow("daily work-session limit");
  });

  it("blocks demanding actions at severe exhaustion and archives no fatal travel", () => {
    let state = resolveAction("TRAVEL", 6, createInitialGameState()).state;
    state = resolveAction("ACCEPT_JOB", 1, state).state;
    state.character.energy = 5;
    const beforeWork = structuredClone(state);
    expect(() => resolveAction("WORK", 1, state)).toThrow("at least 20 energy");
    expect(state).toEqual(beforeWork);

    const endangered = createInitialGameState();
    endangered.character.health = 5;
    endangered.character.hunger = 90;
    endangered.survival.severeHungerMinutes = 119;
    const death = resolveAction("TRAVEL", 2, endangered);
    expect(death.state).toMatchObject({
      character: { health: 0, locationId: 1 },
      survival: { deathCause: "severe hunger" },
    });
    expect(death.message).toContain("life ended from severe hunger");
  });

  it.each([
    ["insufficient money", (state) => { state.character.money = 10; }, "need ₱12", "BUY_ITEM", 4],
    ["out of stock", (state) => { state.storeInventory[0].stock = 0; }, "out of stock", "BUY_ITEM", 1],
    ["missing inventory", () => {}, "only buy back Bottled Water", "SELL_ITEM", 1],
    ["unknown product", () => {}, "product does not exist", "BUY_ITEM", 99],
    ["sale outside store", (state) => {
      state.character.locationId = 1;
      state.inventory = [{ item_name: "Bottled Water", quantity: 1, product_id: 1 }];
      state.storeTransactions = [{
        id: 1, actionType: "BUY_ITEM", productId: 1, locationId: 2, quantity: 1,
        unitPricePesos: 15, totalPricePesos: 15, day: 1, minutes: 480,
      }];
      state.storeInventory[0].stock -= 1;
      state.character.money -= 15;
    }, "only at Aling Maria", "SELL_ITEM", 1],
  ])("rejects %s without mutating state", (_name, prepare, message, actionType, targetId) => {
    const state = resolveAction("TRAVEL", 2, createInitialGameState()).state;
    prepare(state);
    const before = structuredClone(state);
    expect(() => resolveAction(actionType, targetId, state)).toThrow(message);
    expect(state).toEqual(before);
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
